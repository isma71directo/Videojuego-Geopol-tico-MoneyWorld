/**
 * Política › Sociedad › una preocupación › Hablar de ello (Fase 64, tarea f64-t3): el líder da un discurso para
 * destacar el tema, defender lo hecho o quitarle importancia. Antes se ve la probabilidad y quién gana y pierde.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import config from '../sim/config/opinion.json';
import {
  impideElDiscurso,
  MODOS_HABLAR,
  preverDiscurso,
  type AccionOpinion,
  type DiscursoPrevisto,
} from '../sim/decidir-opinion';
import type { AccionGobierno } from '../sim/gobierno';
import { conOpinion, type ModoHablar } from '../sim/opinion';
import type { Partida } from '../sim/partida';
import type { Preocupacion } from '../sim/preocupaciones';
import { primerDiaLibre } from '../sim/viajes';
import { filaDeOpciones } from './acciones-diplomacia-vista';
import { textoTramo } from './citar-vista';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { escogerDia } from './escoger-dia';
import { panel } from './fondos-vista';
import { boton, cifra, cifras, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno } from './nombres-grupos';
import { nombrePreocupacion } from './nombres-opinion';
import { preocupacionMirada } from './opinion-vista';
import { quienGanaEnBreve } from './quien-gana';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/grupos.css';
import './estilos/opinion.css';

const h = 'juego.opinion.hablar';

export interface OpcionesHablar {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}
/** Lo que se está preparando (se conserva al volver a pintar). */
let plan: { partida: string; como: ModoHablar; dia: string | null } = {
  ...{ partida: '', como: 'destacar', dia: null },
};

export function vistaHablar(opciones: OpcionesHablar): VistaRefrescable {
  const { partida, decidir } = opciones;
  const vista = crearVista('banco poblacion grupos opinion opinion--hablar', (elemento) => {
    if (plan.partida !== partida.id) plan = { partida: partida.id, como: 'destacar', dia: null };
    const { paisId } = partida.jugador;
    const estado = partida.paises[paisId];
    if (!conOpinion(estado)) {
      elemento.replaceChildren();
      return;
    }
    const hacer = (accion: AccionOpinion, suena: 'agendaPuesta' | 'boton'): void => {
      sonar(suena);
      decidir({ tipo: 'opinion', accion });
      vista.actualizar();
    };
    const { discurso } = estado.opinion;
    const sobre = preocupacionMirada(partida);
    elemento.replaceChildren(
      ...(discurso
        ? [
            panel(
              'pendiente',
              titulo(t(`${h}.pendiente`)),
              el(
                'div',
                { class: 'gob__acciones' },
                el(
                  'span',
                  {},
                  t(`${h}.puesto`, {
                    modo: t(`${h}.modos.${discurso.como}`),
                    tema: nombrePreocupacion(discurso.sobre),
                    dia: textoTramo(discurso.desde, 1),
                  }),
                ),
                boton(t(`${h}.anular`), () => hacer({ anular: discurso.id }, 'boton'), {
                  class: 'boton boton--pequeno',
                  'data-foco': 'anular-discurso',
                }),
              ),
            ),
          ]
        : []),
      elDiscurso(partida, paisId, sobre, hacer, () => vista.actualizar()),
    );
  });
  return vista;
}

function elDiscurso(
  partida: Partida,
  pais: string,
  sobre: Preocupacion,
  hacer: (accion: AccionOpinion, suena: 'agendaPuesta' | 'boton') => void,
  repintar: () => void,
): HTMLElement {
  const { como } = plan;
  const p = preverDiscurso(partida, pais, { sobre, como })!;
  const impide = (dia: string) => impideElDiscurso(partida, dia);
  const dia = plan.dia && !impide(plan.dia) ? plan.dia : primerDiaLibre(partida, 'discurso', 1);
  return panel(
    'discurso',
    titulo(t(`${h}.titulo`, { tema: nombrePreocupacion(sobre) })),
    nota(t(`${h}.nota`)),
    filaDeOpciones(
      t(`${h}.modo`),
      MODOS_HABLAR,
      como,
      (x) => t(`${h}.modos.${x}`),
      (x) => {
        plan.como = x;
        repintar();
      },
      'modo-hablar',
    ),
    nota(t(`${h}.sirve.${como}`)),
    cifras(
      cifra(
        t(`${h}.probabilidad`),
        porCiento(p.probabilidad),
        p.probabilidad >= 0.5 ? 'bien' : 'mal',
        t(`${h}.probabilidadAyuda`),
      ),
    ),
    el('div', { class: 'opinion__suertes' }, suerte(p, 'bien'), suerte(p, 'mal')),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        dia ? t(`${h}.programar`) : t(`${h}.sinDias`),
        () => {
          if (dia) hacer({ discurso: { sobre, como, desde: dia } }, 'agendaPuesta');
        },
        {
          class: 'boton boton--principal',
          'data-foco': 'programar-discurso',
          ...(p.impide || !dia ? { disabled: '' } : {}),
        },
      ),
      dia && !p.impide
        ? boton(
            textoTramo(dia, 1),
            () =>
              escogerDia({
                ...{ partida, dias: 1, elegido: dia, impide },
                titulo: t(`${h}.titulo`, { tema: nombrePreocupacion(sobre) }),
                antelacion: config.hablar.antelacion,
                maximo: config.hablar.maximo,
                alElegir: (x) => {
                  plan.dia = x;
                  repintar();
                },
              }),
            { class: 'boton boton--pequeno', 'data-foco': 'dia-discurso' },
          )
        : null,
      p.impide
        ? el(
            'small',
            { class: 'grupos__impide', 'data-no': p.impide },
            t(`${h}.no.${p.impide}`, { fecha: p.desde ? formatearFechaLarga(p.desde) : '' }),
          )
        : null,
    ),
  );
}

/** Lo que pasa si sale bien, o si sale mal. */
function suerte(p: DiscursoPrevisto, que: 'bien' | 'mal'): HTMLElement {
  const { lider, popularidad, foco } = p[que];
  const puntos = (n: number): string => t('juego.grupos.general.puntos', { puntos: conSigno(n) });
  const tono = (n: number) => (n ? tonoDe(n) : undefined);
  return el(
    'div',
    { 'data-suerte': que },
    el('h4', {}, t(`${h}.${que}`)),
    cifras(
      cifra(t(`${h}.lider`), puntos(lider), tono(lider)),
      cifra(t(`${h}.popularidad`), puntos(popularidad), tono(popularidad)),
      cifra(
        t(`${h}.seHabla`),
        t(`${h}.${foco > 0 ? 'mas' : 'menos'}`, { n: porCiento(Math.abs(foco)) }),
      ),
    ),
    ...quienGanaEnBreve(p.gana[que]),
  );
}
