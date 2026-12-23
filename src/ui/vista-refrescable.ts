/** Vistas que se vuelven a pintar cada mes y al decidir algo, sin perder el foco del teclado. */
import { el } from './dom';

export interface VistaRefrescable {
  readonly elemento: HTMLElement;
  actualizar(): void;
}

const vistas = new Set<VistaRefrescable>();

/** Pone al día las que están a la vista (cada mes de la partida). */
export function refrescarResumenes(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.actualizar();
    else vistas.delete(vista);
  }
}

/** Crea una vista. Lo que lleva «data-foco» recupera el foco después de pintar. */
export function crearVista(
  clase: string,
  pintar: (elemento: HTMLElement) => void,
): VistaRefrescable {
  const elemento = el('section', { class: clase });
  const vista: VistaRefrescable = {
    elemento,
    actualizar() {
      const activo = document.activeElement;
      const foco = elemento.contains(activo) ? (activo as HTMLElement).dataset.foco : undefined;
      pintar(elemento);
      if (!foco) return;
      const mismo = [...elemento.querySelectorAll<HTMLElement>('[data-foco]')].find(
        (x) => x.dataset.foco === foco,
      );
      mismo?.focus({ preventScroll: true });
    },
  };
  pintar(elemento);
  vistas.add(vista);
  return vista;
}
