/**
 * Las obras del jugador en el mapa del mundo (tarea f43-t3): una grúa en cada región que las tiene, con lo que
 * está hecho. Si alguna está parada por un caso de corrupción, avisa en rojo. Un clic abre la lista de obras.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { conInfraestructuras, parteHecha, type ObraInfra } from '../sim/infraestructuras';
import type { Partida } from '../sim/partida';
import type { PuntoPantalla } from './contagio-mapa';
import { el } from './dom';
import type { MapaConRegiones } from './movimientos-mapa';
import { nombreZona } from './obras-piezas';
import { tituloDeObra } from './obras-vista';

export interface ObrasMapa {
  readonly elemento: HTMLElement;
  refrescar(): void;
  colocar(): void;
}

export function crearObrasMapa(
  mapa: MapaConRegiones,
  partida: Partida,
  abrir: () => void,
): ObrasMapa {
  const elemento = el('div', { class: 'marcas obras-mapa' });
  let marcas: { region: string; boton: HTMLElement }[] = [];
  let vistas = '';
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
      const estado = partida.paises[partida.jugador.paisId];
      const obras = conInfraestructuras(estado) ? estado.infraestructuras.obras : [];
      const clave = obras
        .map((o) => `${o.id}${o.quedan}${o.caso ?? ''}${o.ritmo ?? ''}${o.tramite ?? ''}`)
        .join();
      if (clave === vistas) return;
      vistas = clave;
      const porRegion = new Map<string, ObraInfra[]>();
      for (const o of obras) {
        if (o.region) porRegion.set(o.region, [...(porRegion.get(o.region) ?? []), o]);
      }
      marcas = [...porRegion].map(([region, suyas]) => {
        const hecho = Math.max(...suyas.map(parteHecha));
        const titulo = `${nombreZona(region, partida)}: ${suyas.map(tituloDeObra).join(', ')}`;
        const boton = el(
          'button',
          {
            class: 'obras-mapa__marca',
            type: 'button',
            title: titulo,
            'aria-label': t('juego.obras.marca', { titulo }),
            'data-region': region,
            ...(suyas.some((o) => o.caso) ? { 'data-caso': '' } : {}),
          },
          el(
            'span',
            { style: `--parte: ${Math.round(100 * hecho)}%` },
            icono('grua'),
            suyas.length > 1 ? el('b', {}, String(suyas.length)) : null,
          ),
        );
        boton.addEventListener('click', abrir);
        return { region, boton };
      });
      elemento.replaceChildren(...marcas.map(({ boton }) => boton));
      colocar();
    },
  };
}
