/** Vistas que se vuelven a pintar cada mes y al decidir algo, sin perder el foco del teclado. */
import { el } from './dom';

export interface VistaRefrescable {
  readonly elemento: HTMLElement;
  actualizar(): void;
}

const vistas = new Set<VistaRefrescable>();
/** Las que además cambian con cada día (la agenda). */
const diarias = new Set<VistaRefrescable>();

/** Pone al día las que están a la vista (cada mes de la partida). */
export function refrescarResumenes(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.actualizar();
    else vistas.delete(vista);
  }
}

/** ¿Se está usando? (Un botón a medio pulsar o una lista abierta: si se pinta otra vez, se pierde.) */
const enUso = (elemento: HTMLElement): boolean =>
  elemento.matches(':active') ||
  (document.activeElement instanceof HTMLSelectElement &&
    elemento.contains(document.activeElement));

/** Pone al día las que cambian con cada día y están a la vista. */
export function refrescarDiarias(): void {
  for (const vista of diarias) {
    const { elemento } = vista;
    if (!elemento.isConnected) diarias.delete(vista);
    else if (!elemento.closest('[hidden]') && !enUso(elemento)) vista.actualizar();
  }
}

/** Crea una vista (`diaria`: cambia con cada día). Lo que lleva «data-foco» recupera el foco después de pintar. */
export function crearVista(
  clase: string,
  pintar: (elemento: HTMLElement) => void,
  { diaria = false }: { diaria?: boolean } = {},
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
  if (diaria) diarias.add(vista);
  return vista;
}
