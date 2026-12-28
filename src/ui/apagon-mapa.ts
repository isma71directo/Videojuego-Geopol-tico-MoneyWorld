/**
 * Un apagón en el mapa (tarea f46-t3): las regiones del jugador que se quedan a oscuras se oscurecen y parpadean
 * hasta que vuelve la electricidad (y, si el tiempo va deprisa, al menos unos segundos).
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import type { Partida } from '../sim/partida';
import type { PuntoPantalla } from './contagio-mapa';
import { el } from './dom';
import type { MapaConRegiones } from './movimientos-mapa';
import { nombreZona } from './obras-piezas';
import './estilos/red-electrica.css';

export interface ApagonMapa {
  readonly elemento: HTMLElement;
  refrescar(): void;
  colocar(): void;
}
/** Lo menos que se ve, en milisegundos. */
const MINIMO = 6000;

export function crearApagonMapa(
  mapa: MapaConRegiones,
  partida: Partida,
  abrir: () => void,
  ahora: () => number = () => performance.now(),
): ApagonMapa {
  const elemento = el('div', { class: 'marcas apagon-mapa' });
  let marcas: { region: string; boton: HTMLElement }[] = [];
  let visto = { clave: '', hasta: '', desde: 0 };
  const colocar = (): void => {
    for (const { region, boton } of marcas) {
      const punto: PuntoPantalla | undefined = mapa.enlacesDeRegiones(region, region)[0]?.[0];
      boton.hidden = !punto;
      if (punto) {
        boton.style.transform = `translate(${Math.round(punto[0])}px, ${Math.round(punto[1])}px)`;
      }
    }
  };
  return {
    elemento,
    colocar,
    refrescar() {
      const suyo = partida.paises[partida.jugador.paisId]?.energia?.apagon;
      const clave = suyo ? `${suyo.hasta}${suyo.regiones.join()}` : '';
      if (suyo && clave !== visto.clave) {
        visto = { clave, hasta: suyo.hasta, desde: ahora() };
        marcas = suyo.regiones
          .filter((region) => region)
          .map((region, i) => {
            const titulo = t('juego.energia.precio.apagon.enLaRegion', {
              region: nombreZona(region, partida),
            });
            const boton = el(
              'button',
              {
                class: 'apagon-mapa__marca',
                type: 'button',
                title: titulo,
                'aria-label': titulo,
                'data-region': region,
                style: `--turno: ${(i % 5) * 0.13}s`,
              },
              icono('apagon'),
            );
            boton.addEventListener('click', abrir);
            return { region, boton };
          });
        elemento.replaceChildren(...marcas.map(({ boton }) => boton));
        colocar();
      } else if (
        marcas.length > 0 &&
        partida.fecha > visto.hasta &&
        ahora() - visto.desde > MINIMO
      ) {
        marcas = [];
        elemento.replaceChildren();
      }
    },
  };
}
