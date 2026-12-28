/**
 * Mundo › Diplomacia › Cumbres (Fase 59): se escogen el tema y los invitados, se ve quién iría y por qué no va el resto, lo que
 * cuesta y la probabilidad de que acabe en acuerdo.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/diplomacia.json';
import { preverCumbre, type Invitado, type PrevisionCumbre } from '../sim/cumbres';
import { pesoEnElMundo } from '../sim/imagen';
import type { Partida } from '../sim/partida';
import { gruposDe, type Grupo } from '../sim/alianzas';
import { relacionesDe } from '../sim/relaciones';
import { deQuienDepende } from '../sim/tratados';
import { impedimentoViaje, primerDiaLibre, TEMAS_CUMBRE, type TemaCumbre } from '../sim/viajes';
import { cancelarViaje, filaDeOpciones, laInvitacion } from './acciones-diplomacia-vista';
import { textoTramo } from './citar-vista';
import { sonar } from './componentes/sonidos';
import {
  bandera,
  crearDiplomacia,
  entero,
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
  desplegable,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { listaDePaises, temaDeCumbre } from './nombres-diplomacia';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/acciones-diplomacia.css';

const C = config.cumbres;
const c = 'juego.diplomacia.cumbres';

let plan: { partida: string; tema: TemaCumbre; quienes: string[]; dia?: string } | null = null;
function elPlan(partida: Partida): NonNullable<typeof plan> {
  if (plan?.partida !== partida.id) plan = { partida: partida.id, tema: 'economia', quienes: [] };
  return plan;
}

export const vistaCumbres = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--cumbres', (contexto) => {
    const { partida, pais } = contexto;
    const { cumbres = [], invitacion } = partida.paises[pais]!.diplomacia ?? {};
    const suyo = elPlan(partida);
    const p = preverCumbre(partida, pais, suyo.tema, suyo.quienes);
    return [
      ...(invitacion?.clase === 'cumbre' ? laInvitacion(contexto) : []),
      ...cumbres.map((x) =>
        el(
          'section',
          { class: 'banco__panel', 'data-parte': 'programada' },
          titulo(t(`${c}.programada`, { tema: temaDeCumbre(x.tema) })),
          nota(
            `${textoTramo(x.desde, x.dias)}. ${t(`${c}.van`, { lista: listaDePaises(x.quienes) })}`,
          ),
          el('div', { class: 'gob__acciones' }, cancelarViaje(contexto, x)),
        ),
      ),
      ...(cumbres.some((x) => x.sede === pais)
        ? []
        : [preparar(contexto, p), losInvitados(contexto, p)]),
    ];
  });

/** Los grupos con los que se puede llenar la lista de golpe. */
function gruposQueSeOfrecen({
  partida,
  pais,
}: Contexto): { id: string; nombre: string; ids: string[] }[] {
  const lista = relacionesDe(partida, pais);
  const por = (ids: string[]): string[] =>
    [...ids].sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a)).slice(0, 14);
  const region = partida.paises[pais]?.mercado?.region;
  const todos = lista.map((x) => x.pais);
  return [
    {
      ...{ id: 'region', nombre: t(`${c}.grupos.region`) },
      ids: por(todos.filter((x) => region && partida.paises[x]?.mercado?.region === region)),
    },
    { id: 'amigos', nombre: t(`${c}.grupos.amigos`), ids: lista.slice(0, 10).map((x) => x.pais) },
    { id: 'grandes', nombre: t(`${c}.grupos.grandes`), ids: por(todos).slice(0, 12) },
    ...gruposDe(partida, pais)
      .slice(0, 3)
      .map((g: Grupo) => ({
        ...{ id: g, nombre: t(`juego.diplomacia.grupos.${g}`) },
        ids: por(todos.filter((x) => gruposDe(partida, x).includes(g))),
      })),
  ].filter((x) => x.ids.length >= 2);
}

function preparar(contexto: Contexto, p: PrevisionCumbre): HTMLElement {
  const { partida, pais, hacer, repintar } = contexto;
  const suyo = elPlan(partida);
  const { tema } = suyo;
  const impide = (dia: string): string | null => impedimentoViaje(partida, 'cumbre', dia, p.dias);
  const dia = suyo.dia && !impide(suyo.dia) ? suyo.dia : primerDiaLibre(partida, 'cumbre', p.dias);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'preparar' },
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    filaDeOpciones(
      t(`${c}.tema`),
      TEMAS_CUMBRE,
      tema,
      (x) => t(`${c}.temas.${x}.nombre`),
      (x) => {
        suyo.tema = x;
        repintar();
      },
      'tema',
    ),
    nota(t(`${c}.temas.${tema}.da`)),
    cifras(
      cifra(
        t(`${c}.irian`),
        t(`${c}.de`, { n: String(p.vienen.length), total: String(p.invitados.length) }),
      ),
      cifra(t(`${c}.acuerdo`), porCiento(p.acuerdo), p.acuerdo >= 0.5 ? 'bien' : 'mal'),
      cifra(t(`${c}.coste`), dolares(p.coste)),
      cifra(t(`${c}.relacion`), entero(p.puntos), tonoDe(p.puntos)),
      cifra(t(`${c}.imagen`), conSigno(p.imagen), tonoDe(p.imagen)),
      p.vende ? cifra(t(`${c}.vende`), cambioPorCiento(p.vende), 'bien') : null,
    ),
    el(
      'div',
      { class: 'gob__acciones diplomacia__acciones' },
      boton(
        t(`${c}.convocar`),
        () => {
          if (!dia) return;
          sonar('agendaPuesta');
          hacer({ cumbre: { tema, quienes: suyo.quienes, desde: dia } });
        },
        {
          class: 'boton boton--principal',
          'data-foco': 'convocar-cumbre',
          ...(p.no || !dia ? { disabled: '' } : {}),
        },
      ),
      dia
        ? boton(
            t('juego.diplomacia.acciones.visita.dia', { tramo: textoTramo(dia, p.dias) }),
            () =>
              escogerDia({
                ...{ partida, dias: p.dias, elegido: dia, impide },
                ...{ titulo: t(`${c}.titulo`), antelacion: C.antelacion, maximo: C.maximoDias },
                alElegir: (x) => {
                  suyo.dia = x;
                  repintar();
                },
              }),
            { class: 'boton boton--pequeno', 'data-foco': 'dia-cumbre' },
          )
        : null,
      p.no
        ? el(
            'small',
            { class: 'diplomacia__prevision', 'data-no': p.no },
            t(`${c}.no.${p.no}`, {
              n: String(p.no === 'pocos' ? C.minimo : C.maximo),
              fecha: p.desde ? formatearFechaLarga(p.desde) : '',
              pais: nombrePais(pais),
            }),
          )
        : null,
    ),
  );
}

function losInvitados(contexto: Contexto, p: PrevisionCumbre): HTMLElement {
  const { partida, pais, repintar } = contexto;
  const suyo = elPlan(partida);
  const poner = (ids: readonly string[]): void => {
    sonar('seleccionar');
    suyo.quienes = [...new Set([...suyo.quienes, ...ids])].slice(0, C.maximo);
    repintar();
  };
  const faltan = Object.keys(partida.paises)
    .filter((x) => deQuienDepende(x) === x && x !== pais && !suyo.quienes.includes(x))
    .map((x): [string, string] => [x, nombrePais(x)])
    .sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const fila = (x: Invitado): HTMLElement =>
    el(
      'li',
      { 'data-pais': x.pais, 'data-viene': String(x.viene) },
      bandera(x.pais),
      el('span', {}, nombrePais(x.pais)),
      el(
        'em',
        { 'data-tono': x.viene ? 'bien' : 'mal' },
        x.viene
          ? t(`${c}.va`)
          : t(`${c}.noVa.${x.no}`, {
              rival: x.rival ? nombrePais(x.rival) : '',
              n: String(-x.nota),
            }),
      ),
      boton(
        '×',
        () => {
          suyo.quienes = suyo.quienes.filter((y) => y !== x.pais);
          repintar();
        },
        {
          class: 'acciones-dip__quitar',
          'data-foco': `quitar-${x.pais}`,
          'aria-label': t(`${c}.quitar`, { pais: nombrePais(x.pais) }),
          title: t(`${c}.quitar`, { pais: nombrePais(x.pais) }),
        },
      ),
    );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'invitados' },
    titulo(t(`${c}.invitados`), p.invitados.length),
    el(
      'div',
      { class: 'acciones-dip__opciones' },
      ...gruposQueSeOfrecen(contexto).map((g) =>
        boton(`+ ${g.nombre}`, () => poner(g.ids), {
          class: 'acciones-dip__opcion',
          'data-foco': `grupo-${g.id}`,
        }),
      ),
      suyo.quienes.length
        ? boton(
            t(`${c}.vaciar`),
            () => {
              suyo.quienes = [];
              repintar();
            },
            { class: 'acciones-dip__opcion', 'data-foco': 'vaciar' },
          )
        : null,
    ),
    desplegable(
      t(`${c}.anadir`),
      'anadir-invitado',
      [['', t(`${c}.escoge`)], ...faltan],
      '',
      (id) => {
        if (id) poner([id]);
      },
    ),
    p.invitados.length
      ? el(
          'ul',
          { class: 'acciones-dip__invitados' },
          ...[...p.invitados]
            .sort((a, b) => Number(b.viene) - Number(a.viene) || b.nota - a.nota)
            .map(fila),
        )
      : nota(t(`${c}.nadie`)),
  );
}
