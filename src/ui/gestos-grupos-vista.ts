/**
 * Política › Sociedad › un grupo › Qué hacer (tarea f63-t3): reunirse con sus representantes, pactar una mejora
 * con fecha, darle una ayuda o hacer una campaña. Antes de decidir se ve lo que cuesta, la probabilidad de que
 * salga bien y a quién molesta; y debajo, lo que se ha pactado y cómo va.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { conDatos, type PaisConDatos } from '../sim/acontecimientos';
import config from '../sim/config/grupos.json';
import {
  avanceDelPacto,
  gestoDesde,
  loQuePideUnPacto,
  impideElDia,
  NIVELES_PACTO,
  pactables,
  PACTOS_A_LA_VEZ,
  preverGesto,
  TAMANOS_AYUDA,
  type AccionGrupos,
  type GestoPrevisto,
  type NivelPacto,
  type TamanoAyuda,
} from '../sim/decidir-grupos';
import { sumarMeses } from '../sim/efectos';
import type { AccionGobierno } from '../sim/gobierno';
import type { Grupo, GruposPais, PactoGrupo } from '../sim/grupos';
import type { Partida } from '../sim/partida';
import type { Tema } from '../sim/temas-sociales';
import { primerDiaLibre } from '../sim/viajes';
import { filaDeOpciones } from './acciones-diplomacia-vista';
import { textoTramo } from './citar-vista';
import type { Efecto } from '../av/sonido';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { escogerDia } from './escoger-dia';
import { panel } from './fondos-vista';
import { boton, cifra, cifras, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { grupoMirado } from './grupos-vista';
import { conSigno } from './hechos-vista';
import { dondeSeDecide, losDelGrupo, nombreGrupo, nombreTema } from './nombres-grupos';
import { quienGanaEnBreve } from './quien-gana';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/grupos.css';

const q = 'juego.grupos.gestos';
const { reunion: R, pacto: P } = config.gestos;

export interface OpcionesGestos {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}
type ConGrupos = PaisConDatos & { grupos: GruposPais };

/** Lo que se está preparando (se conserva al volver a pintar). */
interface Plan {
  partida: string;
  tema?: Tema;
  nivel: NivelPacto;
  tamano: TamanoAyuda;
  dia: string | null;
}
const vacio = (partida: string): Plan => ({
  partida,
  nivel: 'importante',
  tamano: 'pequena',
  dia: null,
});
let plan: Plan = vacio('');

interface Contexto extends OpcionesGestos {
  pais: string;
  estado: ConGrupos;
  con: Grupo;
  repintar: () => void;
}
const puntos = (n: number): string => t('juego.grupos.general.puntos', { puntos: conSigno(n) });

export function vistaGestos(opciones: OpcionesGestos): VistaRefrescable {
  const { partida } = opciones;
  const vista = crearVista('banco poblacion grupos grupos--gestos', (elemento) => {
    if (plan.partida !== partida.id) plan = vacio(partida.id);
    const { paisId } = partida.jugador;
    const estado = partida.paises[paisId];
    if (!conDatos(estado) || !estado.grupos) {
      elemento.replaceChildren();
      return;
    }
    const contexto: Contexto = {
      ...opciones,
      ...{ pais: paisId, estado: estado as ConGrupos, con: grupoMirado(partida) },
      repintar: () => vista.actualizar(),
    };
    elemento.replaceChildren(
      ...[
        loPactado(contexto),
        laReunion(contexto),
        elPacto(contexto),
        laAyuda(contexto),
        laCampana(contexto),
      ].filter((x) => x !== null),
    );
  });
  return vista;
}

const hacer = ({ decidir, repintar }: Contexto, accion: AccionGrupos, suena: Efecto): void => {
  sonar(suena);
  decidir({ tipo: 'grupos', accion });
  repintar();
};

/** Lo que cuesta, lo que se gana, la probabilidad y a quién molesta. */
function loPrevisto(x: GestoPrevisto): HTMLElement[] {
  const seguro = x.probabilidad >= 1;
  return [
    cifras(
      seguro
        ? null
        : cifra(
            t(`${q}.probabilidad`),
            porCiento(x.probabilidad),
            x.probabilidad >= 0.5 ? 'bien' : 'mal',
          ),
      cifra(t(`${q}.${seguro ? 'gana' : 'siBien'}`), puntos(x.bien), tonoDe(x.bien)),
      x.mal ? cifra(t(`${q}.siMal`), puntos(x.mal), tonoDe(x.mal)) : null,
      cifra(t(`${q}.cuesta`), x.coste ? dolares(x.coste) : t(`${q}.nadaDeDinero`)),
    ),
    ...(x.gana.grupos.some((g) => g.puntos < 0) ? quienGanaEnBreve(x.gana) : []),
  ];
}
/** Por qué no se puede hacer hoy. */
function porQueNo(
  { estado, con, partida }: Contexto,
  x: GestoPrevisto,
  clase: 'reunion' | 'ayuda' | 'campana' | 'pacto',
): HTMLElement[] {
  if (!x.impide) return [];
  const desde = clase === 'pacto' ? null : gestoDesde(estado.grupos, clase, con, partida.fecha);
  return [
    el(
      'small',
      { class: 'grupos__impide', 'data-no': x.impide },
      t(`${q}.no.${x.impide}`, {
        fecha: desde ? formatearFechaLarga(desde) : '',
        n: String(PACTOS_A_LA_VEZ),
        dinero: dolares(x.coste),
      }),
    ),
  ];
}

// ── Reunirse ──

function laReunion(contexto: Contexto): HTMLElement | null {
  const { partida, pais, estado, con, repintar } = contexto;
  const r = `${q}.reunion`;
  const enAgenda = estado.grupos.reuniones?.find((x) => x.con === con);
  if (enAgenda) {
    return panel(
      'reunion',
      titulo(t(`${r}.titulo`)),
      el(
        'div',
        { class: 'gob__acciones' },
        el('span', {}, t(`${r}.puesta`, { dia: textoTramo(enAgenda.desde, 1) })),
        boton(t(`${r}.anular`), () => hacer(contexto, { anular: enAgenda.id }, 'boton'), {
          class: 'boton boton--pequeno',
          'data-foco': 'anular-grupo',
          title: t(`${r}.anularAyuda`),
        }),
      ),
    );
  }
  const previsto = preverGesto(partida, pais, { clase: 'reunion', con });
  if (!previsto) return null;
  const impide = (dia: string) => impideElDia(partida, dia);
  const dia = plan.dia && !impide(plan.dia) ? plan.dia : primerDiaLibre(partida, 'grupo', 1);
  return panel(
    'reunion',
    titulo(t(`${r}.titulo`)),
    nota(t(`${r}.nota`)),
    ...loPrevisto(previsto),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        dia ? t(`${r}.programar`) : t(`${r}.sinDias`),
        () => {
          if (dia) hacer(contexto, { reunion: { con, desde: dia } }, 'agendaPuesta');
        },
        {
          class: 'boton boton--principal',
          'data-foco': 'reunion-grupo',
          ...(previsto.impide || !dia ? { disabled: '' } : {}),
        },
      ),
      dia && !previsto.impide
        ? boton(
            textoTramo(dia, 1),
            () =>
              escogerDia({
                ...{ partida, dias: 1, elegido: dia, impide },
                titulo: t(`${r}.con`, { con: losDelGrupo(con) }),
                antelacion: R.antelacion,
                maximo: R.maximo,
                alElegir: (x) => {
                  plan.dia = x;
                  repintar();
                },
              }),
            { class: 'boton boton--pequeno', 'data-foco': 'dia-grupo' },
          )
        : null,
      ...porQueNo(contexto, previsto, 'reunion'),
    ),
  );
}

// ── Pactar ──

function elPacto(contexto: Contexto): HTMLElement | null {
  const { partida, pais, estado, con, repintar } = contexto;
  const p = `${q}.pacto`;
  const lista = pactables(partida, pais, con).slice(0, 6);
  // (Se propone lo que más le quita y aún no se ha pactado.)
  const yaEsta = (tema: Tema): boolean =>
    Boolean(estado.grupos.pactos?.some((x) => x.con === con && x.tema === tema));
  const primero = lista.find((x) => !yaEsta(x.tema)) ?? lista[0];
  if (!primero) return null;
  const elegido = lista.find((x) => x.tema === plan.tema) ?? primero;
  const nivel = P.niveles[plan.nivel];
  const previsto = preverGesto(partida, pais, {
    ...{ clase: 'pacto', con, tema: elegido.tema, nivel: plan.nivel },
  });
  if (!previsto) return null;
  const selector = el(
    'select',
    { class: 'grupos__temas', 'data-foco': 'tema-pacto', 'aria-label': t(`${p}.tema`) },
    ...lista.map((x) =>
      el(
        'option',
        { value: x.tema, ...(x.tema === elegido.tema ? { selected: '' } : {}) },
        t(`${p}.opcion`, { tema: nombreTema(x.tema), puntos: conSigno(x.quita) }),
      ),
    ),
  );
  selector.addEventListener('change', () => {
    plan.tema = selector.value as Tema;
    repintar();
  });
  return panel(
    'pacto',
    titulo(t(`${p}.titulo`)),
    nota(t(`${p}.nota`)),
    el('div', { class: 'acciones-dip__fila' }, el('span', {}, t(`${p}.tema`)), selector),
    filaDeOpciones(
      t(`${p}.nivel`),
      NIVELES_PACTO,
      plan.nivel,
      (x) => t(`${p}.niveles.${x}`),
      (x) => {
        plan.nivel = x;
        repintar();
      },
      'nivel-pacto',
    ),
    cifras(
      cifra(
        t(`${p}.pide`),
        t(`${p}.${elegido.baja ? 'baja' : 'sube'}`, {
          n: conSigno(loQuePideUnPacto(elegido.tema, plan.nivel)).slice(1),
        }),
        undefined,
        t(`${p}.pideAyuda`, { nota: conSigno(elegido.nota) }),
      ),
      cifra(t(`${p}.antes`), formatearFechaLarga(sumarMeses(partida.fecha, nivel.meses))),
      cifra(t(`${p}.alFirmar`), puntos(nivel.firma), 'bien'),
      cifra(t(`${p}.siCumple`), puntos(nivel.cumple), 'bien'),
      cifra(t(`${p}.siNo`), puntos(nivel.incumple), 'mal'),
    ),
    ...(previsto.gana.grupos.some((g) => g.puntos < 0) ? quienGanaEnBreve(previsto.gana) : []),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${p}.firmar`),
        () => {
          delete plan.tema;
          hacer(
            contexto,
            { pacto: { con, tema: elegido.tema, nivel: plan.nivel } },
            'presupuestoAprobado',
          );
        },
        {
          class: 'boton boton--principal',
          'data-foco': 'pactar-grupo',
          ...(previsto.impide ? { disabled: '' } : {}),
        },
      ),
      ...porQueNo(contexto, previsto, 'pacto'),
    ),
  );
}

/** Lo que está pactado con todos los grupos, y cómo va: primero lo de este. */
function loPactado({ partida, pais, estado, con }: Contexto): HTMLElement | null {
  const { pactos = [] } = estado.grupos;
  if (pactos.length === 0) return null;
  const p = `${q}.pactado`;
  const fila = (x: PactoGrupo): HTMLElement => {
    const avance = Math.min(1, Math.max(0, avanceDelPacto(partida, pais, x)));
    return el(
      'li',
      { 'data-pacto': x.id },
      el(
        'span',
        {},
        el('strong', {}, t(`${p}.que`, { grupo: nombreGrupo(x.con), tema: nombreTema(x.tema) })),
        el('small', {}, t(`${p}.hasta`, { fecha: formatearFechaLarga(x.hasta) })),
      ),
      el(
        'span',
        {
          class: 'grupos__barra',
          role: 'img',
          'aria-label': t(`${p}.avance`, { parte: porCiento(avance) }),
          'data-nivel': avance >= 1 ? 'bien' : 'normal',
        },
        el('span', { style: `inline-size: ${(100 * avance).toFixed(0)}%` }),
      ),
      el('b', { 'data-tono': avance >= 1 ? 'bien' : undefined }, porCiento(avance)),
      boton(t('juego.grupos.uno.ir'), () => undefined, {
        class: 'boton boton--pequeno',
        'data-ir': dondeSeDecide(x.tema),
      }),
    );
  };
  return panel(
    'pactado',
    titulo(t(`${p}.titulo`)),
    el(
      'ul',
      { class: 'grupos__pactos' },
      ...[...pactos].sort((a, b) => Number(b.con === con) - Number(a.con === con)).map(fila),
    ),
    nota(t(`${p}.nota`)),
  );
}

// ── Ayudar y explicar ──

function laAyuda(contexto: Contexto): HTMLElement | null {
  const { partida, pais, con, repintar } = contexto;
  const a = `${q}.ayuda`;
  const { tamano } = plan;
  const previsto = preverGesto(partida, pais, { clase: 'ayuda', con, tamano });
  if (!previsto) return null;
  return panel(
    'ayuda',
    titulo(t(`${a}.titulo`)),
    nota(t(`${a}.nota`)),
    filaDeOpciones(
      t(`${a}.tamano`),
      TAMANOS_AYUDA,
      tamano,
      (x) => t(`${a}.tamanos.${x}`),
      (x) => {
        plan.tamano = x;
        repintar();
      },
      'tamano-ayuda',
    ),
    ...loPrevisto(previsto),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(t(`${a}.dar`), () => hacer(contexto, { ayuda: { con, tamano } }, 'accionHecha'), {
        class: 'boton boton--principal',
        'data-foco': 'ayudar-grupo',
        ...(previsto.impide ? { disabled: '' } : {}),
      }),
      ...porQueNo(contexto, previsto, 'ayuda'),
    ),
  );
}
function laCampana(contexto: Contexto): HTMLElement | null {
  const { partida, pais, con } = contexto;
  const c = `${q}.campana`;
  const previsto = preverGesto(partida, pais, { clase: 'campana', con });
  if (!previsto) return null;
  return panel(
    'campana',
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    ...loPrevisto(previsto),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(t(`${c}.hacer`), () => hacer(contexto, { campana: { con } }, 'accionHecha'), {
        class: 'boton boton--principal',
        'data-foco': 'campana-grupo',
        ...(previsto.impide ? { disabled: '' } : {}),
      }),
      ...porQueNo(contexto, previsto, 'campana'),
    ),
  );
}
