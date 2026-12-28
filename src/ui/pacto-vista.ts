/**
 * Pactar una ley antes de presentarla (fases 37 y 38): lo que les parece a los sindicatos y a los empresarios,
 * si la firmarían hoy, el botón para reunirse y el riesgo de huelga.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { AccionGobierno } from '../sim/gobierno';
import { AGENTES, type Agente } from '../sim/laboral';
import { impedimentoPeticion, preverPropuesta, type TipoPeticion } from '../sim/negociacion';
import { gustaLaLey, pactosPara, type CambioPactable, type LeyPactable } from '../sim/pactos';
import type { Partida } from '../sim/partida';
import { personajeDe } from '../sim/personajes';
import { botonReunirse } from './citar-vista';
import { el } from './dom';
import { nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import './estilos/laboral.css';

const p = 'juego.pacto';

/** Lo que se le pide a cada uno en la reunión. */
const PETICION: Record<LeyPactable, Record<Agente, TipoPeticion>> = {
  laboral: { sindicatos: 'pactoSindical', empresarios: 'pactoPatronal' },
  pensiones: { sindicatos: 'pensionesSindical', empresarios: 'pensionesPatronal' },
};

interface Opciones {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** La partida, como si ya se hubiera preparado esta ley. */
function conBorrador(partida: Partida, ley: LeyPactable, cambio: CambioPactable): Partida {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  return {
    ...partida,
    paises: {
      ...partida.paises,
      [pais]: { ...estado, [ley]: { ...estado[ley], borrador: cambio } },
    },
  };
}

/** Lo que le parece la ley a uno, si la pactaría y el botón para reunirse. */
function unAgente(
  { partida, decidir }: Opciones,
  ley: LeyPactable,
  quien: Agente,
  cambio: CambioPactable,
  { valen, rotos }: { valen: Agente[]; rotos: Agente[] },
): HTMLElement {
  const estado = partida.paises[partida.jugador.paisId]!;
  const gusta = gustaLaLey(estado, ley, quien, cambio);
  const tono = gusta >= 0.5 ? 'bien' : gusta <= -0.5 ? 'mal' : undefined;
  const prueba = conBorrador(partida, ley, cambio);
  const personaje = personajeDe(prueba, quien);
  const pide = PETICION[ley][quien];
  const impide = personaje ? impedimentoPeticion(prueba, personaje, pide) : 'borrador';
  const situacion = valen.includes(quien)
    ? t(`${p}.firmado`, { fecha: formatearFechaLarga(estado[ley]!.pactos![quien]!.hasta) })
    : rotos.includes(quien)
      ? t(`${p}.seRompe`)
      : personaje && !impide
        ? t(`${p}.aceptaria`, {
            parte: porCiento(preverPropuesta(prueba, personaje, { pide, dinero: 0 }).probabilidad),
          })
        : '';
  const reunirse = valen.includes(quien) ? null : botonReunirse(quien);
  // (La ley se lleva a la reunión tal como está ahora: se guarda antes de escoger el día.)
  reunirse?.addEventListener(
    'click',
    () => decidir({ tipo: ley, cambio, borrador: true } as AccionGobierno),
    true,
  );
  return el(
    'li',
    { 'data-quien': quien },
    el(
      'div',
      {},
      el('strong', {}, t(`${p}.${quien}`)),
      el('span', { 'data-tono': tono }, t(`${p}.opinion`, { puntos: conSigno(gusta) })),
      el('span', { 'data-estado': rotos.includes(quien) ? 'roto' : '' }, situacion),
    ),
    reunirse,
  );
}

/** El panel del pacto. `riesgo`: la probabilidad de huelga con los pactos que valen. */
export function panelDelPacto(
  opciones: Opciones,
  ley: LeyPactable,
  cambio: CambioPactable,
  riesgo: (pactos: readonly Agente[]) => number,
): HTMLElement {
  const { partida } = opciones;
  const pactos = pactosPara(partida.paises[partida.jugador.paisId]!, ley, cambio, partida.fecha);
  const huelga = riesgo(pactos.valen);
  return el(
    'section',
    { class: 'laboral__pacto', 'aria-label': t(`${p}.titulo`) },
    titulo(t(`${p}.titulo`)),
    el('ul', {}, ...AGENTES.map((x) => unAgente(opciones, ley, x, cambio, pactos))),
    el(
      'p',
      { class: 'gob__nota', 'data-tono': huelga >= 0.2 ? 'mal' : undefined, 'data-huelga': '' },
      huelga > 0 ? t(`${p}.huelga`, { parte: porCiento(huelga) }) : t(`${p}.sinHuelga`),
    ),
    nota(t(`${p}.nota`)),
  );
}

/** «Ley pactada con los sindicatos.», en una ley que ya está en trámite. */
export const pactadaCon = (pactos: readonly Agente[] | undefined): HTMLElement[] =>
  pactos?.length
    ? [
        nota(
          t(`${p}.con`, {
            quienes: pactos.map((x) => t(`${p}.los.${x}`)).join(` ${t(`${p}.y`)} `),
          }),
        ),
      ]
    : [];
