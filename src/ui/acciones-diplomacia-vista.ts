/**
 * Mundo › Diplomacia › Acciones (Fase 59): lo que se puede hacer con un país. Quién espera una respuesta, la embajada, la visita
 * oficial y lo que hay en la agenda. Antes de decidir se ve lo que cuesta, lo que cambia y la probabilidad de que salga bien.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/diplomacia.json';
import { costeDeLaInvitacion, diaDeLaInvitacion, LO_QUE_VUELVE } from '../sim/decidir-diplomacia';
import {
  diplomaticosLibres,
  embajadaDe,
  loQueCuestanLasEmbajadas,
  loQueNecesita,
  NIVELES_EMBAJADA,
  preverEmbajada,
  preverPlazas,
} from '../sim/embajadas';
import { relacionEntre, relacionesDe } from '../sim/relaciones';
import {
  DISCURSOS,
  impedimentoViaje,
  MOTIVOS_VISITA,
  primerDiaLibre,
  type Cumbre,
  type Discurso,
  type Invitacion,
  type MotivoVisita,
  type SentidoVisita,
  type Visita,
} from '../sim/viajes';
import { preverVisita, viajesDelAno } from '../sim/visitas';
import { textoTramo } from './citar-vista';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import {
  bandera,
  crearDiplomacia,
  elMirado,
  entero,
  nombreNivel,
  type Contexto,
  type OpcionesDiplomacia,
} from './diplomacia-vista';
import { el } from './dom';
import { escogerDia } from './escoger-dia';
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
  conPocasLibertades,
  listaDePaises,
  nombreEmbajada,
  nombrePacto,
  temaDeCumbre,
} from './nombres-diplomacia';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/acciones-diplomacia.css';

const v = 'juego.diplomacia';
const a = `${v}.acciones`;

/** Lo que se está preparando para una visita. */
let plan: {
  partida: string;
  con: string;
  sentido: SentidoVisita;
  motivo: MotivoVisita;
  dice: Discurso;
  dia?: string;
} | null = null;
function elPlan({ partida }: Contexto, con: string): NonNullable<typeof plan> {
  if (plan?.partida !== partida.id || plan.con !== con)
    plan = {
      ...{ partida: partida.id, con, sentido: 'va', motivo: 'comercio', dice: 'cordial' },
    };
  return plan;
}

export const vistaAccionesDiplomaticas = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--acciones', (contexto) => {
    const lista = relacionesDe(contexto.partida, contexto.pais);
    const con = elMirado(contexto, lista);
    return [
      ...(laQueEspera(contexto)?.de === con ? laInvitacion(contexto) : []),
      elPais(contexto, con),
      laEmbajada(contexto, con),
      laVisita(contexto, con),
      laAgenda(contexto, con),
    ];
  });
const laQueEspera = ({ partida, pais }: Contexto): Invitacion | undefined => {
  const x = partida.paises[pais]!.diplomacia?.invitacion;
  return x?.clase === 'visita' || x?.clase === 'cumbre' ? x : undefined;
};
/** Las visitas y las cumbres con todos los países, y las que están por contestar. */
export const vistaVisitas = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--acciones', (contexto) => [
    ...(laQueEspera(contexto) ? laInvitacion(contexto) : []),
    laAgenda(contexto),
  ]);

/** Una opción en una lista de la que se escoge una. */
export function opcion(
  texto: string,
  elegida: boolean,
  alPulsar: () => void,
  foco: string,
  ...mas: HTMLElement[]
): HTMLElement {
  const b = boton(
    '',
    () => {
      sonar('seleccionar');
      alPulsar();
    },
    { class: 'contratos__tipo', 'aria-pressed': String(elegida), 'data-foco': foco },
  );
  b.append(el('strong', {}, texto), ...mas);
  return b;
}
export const em = (texto: string, tono?: 'bien' | 'mal'): HTMLElement =>
  el('em', { 'data-tono': tono }, texto);
/** Una fila de opciones cortas, con su nombre. */
export function filaDeOpciones<T extends string>(
  nombre: string,
  opciones: readonly T[],
  actual: T,
  textoDe: (x: T) => string,
  alElegir: (x: T) => void,
  foco: string,
): HTMLElement {
  return el(
    'div',
    { class: 'acciones-dip__fila', role: 'group', 'aria-label': nombre },
    el('span', {}, nombre),
    el(
      'div',
      { class: 'acciones-dip__opciones' },
      ...opciones.map((x) =>
        boton(
          textoDe(x),
          () => {
            sonar('seleccionar');
            alElegir(x);
          },
          {
            class: 'acciones-dip__opcion',
            'aria-pressed': String(x === actual),
            'data-foco': `${foco}-${x}`,
          },
        ),
      ),
    ),
  );
}

// ── El país ──

export function elPais(contexto: Contexto, con: string): HTMLElement {
  const { partida, pais } = contexto;
  const puntos = relacionEntre(partida, pais, con);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'pais', 'data-pais': con },
    el(
      'div',
      { class: 'diplomacia__cabeza' },
      bandera(con),
      el(
        'div',
        {},
        titulo(nombrePais(con)),
        el('p', { class: 'diplomacia__nivel' }, nombreNivel(puntos)),
      ),
      el('strong', { 'data-tono': tonoDe(Math.round(puntos)) }, entero(puntos)),
    ),
  );
}

// ── La embajada ──

function laEmbajada({ partida, pais, hacer }: Contexto, con: string): HTMLElement {
  const e = `${a}.embajada`;
  const hoy = embajadaDe(partida, pais, con);
  const suya = embajadaDe(partida, con, pais);
  const libres = diplomaticosLibres(partida, pais);
  const mes = loQueCuestanLasEmbajadas(partida, pais);
  const previsiones = NIVELES_EMBAJADA.map((nivel) => ({
    nivel,
    p: preverEmbajada(partida, pais, con, nivel),
  }));
  const imposible = previsiones.find(({ p }) =>
    ['suya', 'territorio', 'noReconocido', 'sinRelaciones'].includes(p.no ?? ''),
  )?.p.no;
  const plazas = preverPlazas(partida, pais);
  const llegan = partida.paises[pais]!.diplomacia?.plazas;
  const cambiar = (nivel: (typeof NIVELES_EMBAJADA)[number]): void => {
    const { p } = previsiones[nivel]!;
    const que =
      nivel === 0 ? 'cerrar' : p.hoy === 0 ? 'abrir' : nivel > p.hoy ? 'ampliar' : 'reducir';
    void pedirConfirmacion({
      titulo: t(`${e}.${que}.titulo`, { pais: nombrePais(con) }),
      texto: t(`${e}.${nivel > p.hoy ? 'subeTexto' : 'bajaTexto'}`, {
        ...{ dinero: dolares(p.coste), mes: dolares(Math.abs(p.mes)) },
        ...{ n: String(Math.abs(p.diplomaticos)), pais: nombrePais(con) },
      }),
      aceptar: t(`${e}.${que}.aceptar`),
      cancelar: t(`${v}.cancelar`),
      peligro: nivel < p.hoy,
    }).then((si) => {
      if (!si) return;
      sonar(nivel > p.hoy ? 'banderaSube' : 'accionRetirada');
      hacer({ embajada: { en: con, nivel } });
    });
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'embajada' },
    titulo(t(`${e}.titulo`)),
    nota(t(`${e}.nota`)),
    imposible
      ? nota(t(`${e}.no.${imposible}`, { pais: nombrePais(con) }))
      : el(
          'div',
          { class: 'contratos__tipos acciones-dip__embajadas' },
          el(
            'div',
            { class: 'contratos__cabecera' },
            ...(['tamano', 'coste', 'mes', 'diplomaticos', 'relacion', 'ventas'] as const).map(
              (k) => el('span', {}, t(`${e}.${k}`)),
            ),
          ),
          ...previsiones.map(({ nivel, p }) => {
            const es = nivel === hoy;
            const b = boton('', () => cambiar(nivel), {
              class: 'contratos__tipo',
              'aria-pressed': String(es),
              'data-foco': `embajada-${nivel}`,
              ...(p.no ? { disabled: '' } : {}),
              title: p.no && !es ? t(`${e}.no.${p.no}`, { pais: nombrePais(con) }) : undefined,
            });
            b.append(
              el(
                'strong',
                {},
                t(`${e}.tamanos.${nivel}`),
                es ? el('small', {}, t(`${e}.hoy`)) : null,
              ),
              em(es || !p.coste ? '—' : dolares(p.coste)),
              em(
                es ? '—' : `${p.mes < 0 ? '−' : '+'}${dolares(Math.abs(p.mes))}`,
                es ? undefined : tonoDe(-p.mes),
              ),
              em(String(loQueNecesita(nivel))),
              em(es ? '—' : entero(p.puntos), es ? undefined : tonoDe(p.puntos)),
              em(es ? '—' : cambioPorCiento(p.vende), es ? undefined : tonoDe(p.vende)),
            );
            return b;
          }),
        ),
    imposible ? null : nota(t(`${e}.suya`, { pais: nombrePais(con), que: nombreEmbajada(suya) })),
    cifras(
      cifra(
        t(`${e}.todos`),
        Math.round(partida.paises[pais]!.diplomacia!.diplomaticos).toLocaleString('es-ES'),
      ),
      cifra(t(`${e}.libres`), libres.toLocaleString('es-ES'), libres > 0 ? 'bien' : 'mal'),
      cifra(
        t(`${e}.masAlMes`),
        Math.round(mes) ? `${mes < 0 ? '−' : '+'}${dolares(Math.abs(mes))}` : t(`${e}.como`),
        tonoDe(-Math.round(mes)),
      ),
    ),
    el(
      'div',
      { class: 'gob__acciones diplomacia__acciones' },
      boton(
        t(`${e}.plazas.boton`, { n: String(plazas.cuantas) }),
        () => {
          sonar('accionPrograma');
          hacer({ plazas: true });
        },
        {
          class: 'boton boton--pequeno',
          'data-foco': 'plazas',
          ...(plazas.no ? { disabled: '' } : {}),
        },
      ),
      el(
        'small',
        { class: 'diplomacia__prevision' },
        llegan
          ? t(`${e}.plazas.llegan`, {
              n: String(llegan.cuantas),
              fecha: formatearFechaLarga(llegan.llegan),
            })
          : t(`${e}.plazas.prevision`, {
              ...{ dinero: dolares(plazas.coste), mes: dolares(plazas.mes) },
              meses: String(plazas.meses),
            }),
      ),
    ),
  );
}

// ── La visita ──

function laVisita(contexto: Contexto, con: string): HTMLElement {
  const { partida, pais, hacer, repintar } = contexto;
  const w = `${a}.visita`;
  const suPlan = elPlan(contexto, con);
  const { sentido, motivo, dice } = suPlan;
  const p = preverVisita(partida, pais, { con, sentido, motivo, dice });
  const impide = (dia: string): string | null => impedimentoViaje(partida, 'visita', dia, p.dias);
  const dia =
    suPlan.dia && !impide(suPlan.dia) ? suPlan.dia : primerDiaLibre(partida, 'visita', p.dias);
  const nunca = p.no === 'suya' || p.no === 'territorio' || p.no === 'noReconocido';
  const poner =
    <K extends 'sentido' | 'motivo' | 'dice'>(campo: K) =>
    (x: NonNullable<typeof plan>[K]): void => {
      suPlan[campo] = x;
      repintar();
    };
  const quien = nombrePais(con);
  const viajes = viajesDelAno(partida, pais);
  const da = [
    ...(p.vende ? [t(`${w}.da.vende`, { n: cambioPorCiento(p.vende), pais: quien })] : []),
    ...(p.pacto ? [t(`${w}.da.pacto`, { pais: quien })] : []),
    ...(p.olvida ? [t(`${w}.da.olvida`, { n: String(Math.round(p.olvida)) })] : []),
  ];
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'visita' },
    titulo(t(`${w}.titulo`)),
    nota(t(`${w}.nota`)),
    ...(nunca
      ? [nota(t(`${w}.no.${p.no}`, { pais: quien }))]
      : [
          filaDeOpciones(
            t(`${w}.sentido`),
            ['va', 'viene'] as const,
            sentido,
            (x) => t(`${w}.quienes.${x}`, { pais: quien }),
            poner('sentido'),
            'sentido',
          ),
          filaDeOpciones(
            t(`${w}.motivo`),
            MOTIVOS_VISITA,
            motivo,
            (x) => t(`${w}.motivos.${x}`),
            poner('motivo'),
            'motivo',
          ),
          filaDeOpciones(
            t(`${w}.dice`),
            DISCURSOS,
            dice,
            (x) => t(`${w}.discursos.${x}`),
            poner('dice'),
            'dice',
          ),
          cifras(
            cifra(
              t(`${w}.acepta`),
              t(`${w}.${p.hay >= p.pide ? 'si' : 'noQuiere'}`),
              p.hay >= p.pide ? 'bien' : 'mal',
              t(`${w}.pide`, { n: entero(p.pide), hay: entero(p.hay) }),
            ),
            cifra(t(`${w}.bien`), porCiento(p.bien), p.bien >= 0.5 ? 'bien' : 'mal'),
            cifra(t(`${w}.mal`), porCiento(p.mal)),
            cifra(t(`${w}.coste`), dolares(p.coste)),
            cifra(t(`${w}.relacion`), entero(p.puntos), tonoDe(p.puntos)),
            cifra(t(`${w}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
            p.imagen ? cifra(t(`${w}.imagen`), conSigno(p.imagen), tonoDe(p.imagen)) : null,
          ),
          nota(
            [
              t(`${w}.siBien`),
              ...da,
              ...(p.cansa ? [t(`${w}.cansa`, { n: String(viajes) })] : []),
            ].join(' '),
          ),
          el(
            'div',
            { class: 'gob__acciones diplomacia__acciones' },
            boton(
              dia ? t(`${w}.programar`) : t(`${w}.sinDias`),
              () => {
                if (!dia) return;
                sonar('agendaPuesta');
                hacer({ visita: { con, sentido, motivo, dice, desde: dia } });
              },
              {
                class: 'boton boton--principal',
                'data-foco': 'programar-visita',
                ...(p.no || !dia ? { disabled: '' } : {}),
              },
            ),
            dia
              ? boton(
                  t(`${w}.dia`, { tramo: textoTramo(dia, p.dias) }),
                  () =>
                    escogerDia({
                      ...{ partida, dias: p.dias, elegido: dia, impide },
                      titulo: t(`${w}.sentidos.${sentido}`, { pais: quien }),
                      antelacion: config.visitas.antelacion,
                      maximo: config.visitas.maximo,
                      alElegir: (x) => {
                        suPlan.dia = x;
                        repintar();
                      },
                    }),
                  { class: 'boton boton--pequeno', 'data-foco': 'dia-visita' },
                )
              : null,
            p.no
              ? el(
                  'small',
                  { class: 'diplomacia__prevision', 'data-no': p.no },
                  t(`${w}.no.${p.no}`, {
                    ...{ pais: quien, n: entero(p.pide), hay: entero(p.hay) },
                    fecha: p.desde ? formatearFechaLarga(p.desde) : '',
                  }),
                )
              : null,
          ),
        ]),
  );
}

// ── La agenda y quien espera respuesta ──

export function cancelarViaje({ hacer }: Contexto, x: Visita | Cumbre): HTMLElement {
  const q = `${a}.cancelar`;
  return boton(
    t(`${q}.boton`),
    () => {
      void pedirConfirmacion({
        titulo: t(`${q}.titulo`),
        texto: t(`${q}.texto`, { dinero: dolares(LO_QUE_VUELVE * x.coste) }),
        aceptar: t(`${q}.aceptar`),
        cancelar: t(`${q}.volver`),
        peligro: true,
      }).then((si) => {
        if (si) hacer({ cancela: x.id });
      });
    },
    { class: 'boton boton--pequeno', 'data-foco': `cancela-${x.id}` },
  );
}
function laAgenda(contexto: Contexto, solo?: string): HTMLElement {
  const { partida, pais } = contexto;
  const { visitas = [], cumbres = [] } = partida.paises[pais]!.diplomacia ?? {};
  const g = `${a}.agenda`;
  const filas = [
    ...visitas.map((x) => ({
      ...{ x, con: x.con },
      texto: t(`${a}.visita.sentidos.${x.sentido}`, { pais: nombrePais(x.con) }),
      mas: t(`${a}.visita.motivos.${x.motivo}`),
    })),
    ...cumbres.map((x) => ({
      ...{ x, con: x.sede },
      texto: t(`${g}.cumbre`, { tema: temaDeCumbre(x.tema) }),
      mas: t(`${g}.paises`, { n: String(x.quienes.length + 1) }),
    })),
  ]
    .filter(({ con }) => !solo || con === solo)
    .sort((r, s) => r.x.desde.localeCompare(s.x.desde));
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'agenda' },
    titulo(t(`${g}.titulo`), filas.length),
    filas.length
      ? el(
          'ul',
          { class: 'contratos__lista' },
          ...filas.map(({ x, con, texto, mas }) =>
            el(
              'li',
              { 'data-viaje': x.id },
              el(
                'div',
                { class: 'diplomacia__cabeza' },
                bandera(con),
                el(
                  'div',
                  {},
                  el('strong', {}, texto),
                  el('small', {}, `${textoTramo(x.desde, x.dias)} · ${mas}`),
                ),
                cancelarViaje(contexto, x),
              ),
            ),
          ),
        )
      : nota(t(`${g}.nada${solo ? 'Con' : ''}`, { pais: solo ? nombrePais(solo) : '' })),
  );
}
/** Lo que se dice de cada cosa que piden. */
function textoDeLaInvitacion(x: Invitacion): { titulo: string; texto: string } {
  const i = `${a}.invitacion.${x.clase}`;
  const pais = nombrePais(x.de);
  switch (x.clase) {
    case 'visita':
      return {
        titulo: t(`${i}.titulo`, { pais }),
        texto: t(`${i}.texto`, {
          motivo: t(`${a}.visita.motivos.${x.motivo}`).toLocaleLowerCase('es'),
        }),
      };
    case 'cumbre':
      return {
        titulo: t(`${i}.titulo`, { pais, tema: temaDeCumbre(x.tema) }),
        texto: t(`${i}.texto`, { lista: listaDePaises(x.quienes) }),
      };
    case 'pacto':
      return {
        titulo: t(`${i}.titulo`, { pais, pacto: nombrePacto(x.pacto) }),
        texto: t(`${v}.pactos.obliga.${x.pacto}`, { pais }),
      };
    case 'apoyo':
      return {
        titulo: t(`${i}.titulo`, { pais }),
        texto: t(`${i}.texto`, { hecho: t(`juego.hechos.tipos.${x.hecho}.nombre`) }),
      };
    case 'extradita':
      return {
        titulo: t(`${i}.titulo`, { pais }),
        texto: t(`${i}.${conPocasLibertades(x.de) ? 'textoPocas' : 'texto'}`),
      };
  }
}
export function laInvitacion({ partida, pais, hacer }: Contexto): HTMLElement[] {
  const x = partida.paises[pais]!.diplomacia?.invitacion;
  if (!x) return [];
  const i = `${a}.invitacion`;
  const viaje = x.clase === 'visita' || x.clase === 'cumbre';
  const dia = diaDeLaInvitacion(partida, x);
  const dias = x.clase === 'visita' ? config.visitas.dias.viene : config.cumbres.dias;
  const coste = costeDeLaInvitacion(partida, x);
  const puede = dia !== null && (partida.paises[pais]!.tesoreria ?? 0) >= coste;
  const responder = (si: boolean) => () => {
    sonar(si ? 'agendaPuesta' : 'boton');
    hacer({ responde: { id: x.id, si } });
  };
  const textos = textoDeLaInvitacion(x);
  return [
    el(
      'section',
      {
        class: 'banco__panel acciones-dip__invita',
        'data-parte': 'invitacion',
        'data-clase': x.clase,
      },
      el(
        'div',
        { class: 'diplomacia__cabeza' },
        icono(ICONO_INVITACION[x.clase]),
        bandera(x.de),
        el(
          'div',
          {},
          el('strong', {}, textos.titulo),
          el('small', {}, t(`${i}.hasta`, { fecha: formatearFechaLarga(x.hasta) })),
        ),
      ),
      nota(textos.texto),
      viaje || coste
        ? cifras(
            viaje
              ? cifra(
                  t(`${i}.dia`),
                  dia ? textoTramo(dia, dias) : t(`${i}.ocupado`),
                  dia ? undefined : 'mal',
                )
              : null,
            cifra(t(`${a}.visita.coste`), dolares(coste)),
          )
        : null,
      viaje ? null : nota(t(`${i}.siNo.${x.clase}`, { pais: nombrePais(x.de) })),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(t(`${i}.si`), responder(true), {
          class: 'boton boton--principal',
          'data-foco': 'invitacion-si',
          ...(puede ? {} : { disabled: '' }),
        }),
        boton(t(`${i}.no`), responder(false), { 'data-foco': 'invitacion-no' }),
      ),
    ),
  ];
}
const ICONO_INVITACION = {
  visita: 'visita-oficial',
  cumbre: 'cumbre',
  pacto: 'pacto',
  apoyo: 'mano-corazon',
  extradita: 'esposas',
} as const;
