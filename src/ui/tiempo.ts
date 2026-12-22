/**
 * Controles del tiempo de la partida (tarea f11-t3): pausa y tres velocidades, con una, dos y tres
 * flechas (ajuste f25-a3), en la barra superior, con el ratón o con el teclado (espacio y 1 a 3).
 * Desde la tarea f12-t1 solo eligen la velocidad: el tiempo lo cuenta el motor, en su Web Worker,
 * y la pantalla se entera por sus mensajes.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import { EMPIEZA_EN_PAUSA, idVelocidad, VELOCIDADES, type Velocidad } from '../sim/reloj';
import { el } from './dom';

export interface OpcionesTiempo {
  /** Al pausar, seguir o cambiar de velocidad (para avisar al motor y para el sonido). */
  alCambiarVelocidad?: (velocidad: Velocidad, antes: Velocidad) => void;
}

export interface ControlTiempo {
  /** Los botones de pausa y de velocidad. */
  elemento: HTMLElement;
  readonly velocidad: Velocidad;
  ponerVelocidad(velocidad: Velocidad): void;
  /**
   * Enseña una velocidad que ya ha cambiado en el motor (la pausa automática, tarea f13-t3), sin
   * volver a avisar.
   */
  reflejarVelocidad(velocidad: Velocidad): void;
  /** Pausa o sigue a la última velocidad. */
  alternarPausa(): void;
  /** Atajos: espacio (pausa) y 1 a 3 (velocidades). Devuelve si ha usado la tecla. */
  alTeclear(evento: KeyboardEvent): boolean;
  destruir(): void;
}

/** ¿Se está escribiendo o la tecla va a un control que la necesita (espacio en un botón)? */
function teclaParaOtro(destino: EventTarget | null, tecla: string): boolean {
  if (!(destino instanceof HTMLElement)) return false;
  if (destino.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(destino.tagName)) {
    return true;
  }
  return tecla === ' ' && ['BUTTON', 'A', 'SUMMARY'].includes(destino.tagName);
}

/** Una, dos y tres flechas. */
const ICONOS: Record<string, NombreIcono> = {
  normal: 'velocidadNormal',
  rapida: 'velocidadRapida',
  muyRapida: 'velocidadMuyRapida',
};

const nombreDe = (v: Velocidad): string => t(`juego.partida.tiempo.nombres.${idVelocidad(v)}`);

export function crearControlTiempo(opciones: OpcionesTiempo = {}): ControlTiempo {
  const velocidades = VELOCIDADES.filter((v) => v > 0);

  let velocidad: Velocidad = EMPIEZA_EN_PAUSA ? 0 : velocidades[0]!;
  /** Velocidad a la que se sigue tras una pausa. */
  let ultima: Velocidad = velocidades[0]!;

  const pausa = el('button', { class: 'tiempo__boton tiempo__pausa', type: 'button' });
  pausa.append(icono('pausa'));
  const botones = velocidades.map((v, i) => {
    const titulo = t('juego.partida.tiempo.velocidad', { nombre: nombreDe(v), tecla: i + 1 });
    const boton = el(
      'button',
      {
        class: 'tiempo__boton tiempo__velocidad',
        type: 'button',
        'data-velocidad': v,
        title: titulo,
        'aria-label': titulo,
      },
      icono(ICONOS[idVelocidad(v)!]!),
    );
    boton.addEventListener('click', () => ponerVelocidad(v));
    return boton;
  });
  const estado = el('span', { class: 'oculto-visual', role: 'status' });
  const elemento = el(
    'div',
    { class: 'tiempo', role: 'group', 'aria-label': t('juego.partida.tiempo.etiqueta') },
    pausa,
    ...botones,
    estado,
  );
  pausa.addEventListener('click', () => alternarPausa());

  function pintar(): void {
    const parado = velocidad === 0;
    const texto = t(parado ? 'juego.partida.tiempo.seguir' : 'juego.partida.tiempo.pausar');
    pausa.setAttribute('aria-label', texto);
    pausa.title = texto;
    pausa.setAttribute('aria-pressed', String(parado));
    elemento.dataset.velocidad = String(velocidad);
    for (const boton of botones) {
      const suya = Number(boton.dataset.velocidad);
      boton.setAttribute('aria-pressed', String(suya === velocidad));
      // En pausa se marca la velocidad a la que se reanudará.
      boton.classList.toggle('tiempo__velocidad--siguiente', parado && suya === ultima);
    }
    estado.textContent = parado
      ? t('juego.partida.tiempo.enPausa')
      : t('juego.partida.tiempo.aVelocidad', { nombre: nombreDe(velocidad) });
  }

  function ponerVelocidad(nueva: Velocidad): void {
    if (!VELOCIDADES.includes(nueva) || nueva === velocidad) return;
    const antes = velocidad;
    velocidad = nueva;
    if (nueva > 0) ultima = nueva;
    pintar();
    opciones.alCambiarVelocidad?.(nueva, antes);
  }

  function alternarPausa(): void {
    ponerVelocidad(velocidad === 0 ? ultima : 0);
  }

  pintar();

  return {
    elemento,
    get velocidad() {
      return velocidad;
    },
    ponerVelocidad,
    reflejarVelocidad(nueva) {
      if (!VELOCIDADES.includes(nueva) || nueva === velocidad) return;
      velocidad = nueva;
      if (nueva > 0) ultima = nueva;
      pintar();
    },
    alternarPausa,
    alTeclear(evento) {
      if (evento.ctrlKey || evento.altKey || evento.metaKey || evento.defaultPrevented) {
        return false;
      }
      if (teclaParaOtro(evento.target, evento.key)) return false;
      if (evento.key === ' ') {
        evento.preventDefault();
        if (!evento.repeat) alternarPausa();
        return true;
      }
      // Una tecla por botón, en orden.
      const indice = /^[1-9]$/.test(evento.key) ? Number(evento.key) - 1 : -1;
      if (indice >= 0 && velocidades[indice] !== undefined) {
        evento.preventDefault();
        ponerVelocidad(velocidades[indice]);
        return true;
      }
      return false;
    },
    destruir() {
      velocidad = 0;
    },
  };
}
