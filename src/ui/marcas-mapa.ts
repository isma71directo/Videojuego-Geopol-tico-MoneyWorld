/**
 * Marcas en el mapa donde pasan las cosas (tarea f23-t4): lo del jugador y lo importante de los
 * demás, con el icono y el color de su clase. Las que aún se pueden atender laten. Un clic abre la
 * ventana de lo que ha pasado.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { claseDe, type Acontecimiento } from '../sim/acontecimientos';
import type { Partida } from '../sim/partida';
import { estaAbierta } from '../sim/respuestas';
import { animar } from './componentes/animacion';
import { el } from './dom';
import { iconoDelHecho, lugarDe, titularDe } from './hechos-vista';
import { importanciaDe, IMPORTANTE, tonoDe } from './noticias';

/** Cuántos días se queda una marca y cuántas hay a la vez. */
const DIAS = 45;
const MAXIMO = 24;
/** Las que caen en el mismo sitio, una al lado de otra (píxeles). */
const PASO = 26;

/** Lo que hace falta del mapa: dónde cae un punto en la pantalla (o en ninguna parte). */
export interface MapaConPuntos {
  puntosEnPantalla(lat: number, lon: number): readonly [number, number][];
}

/** Lo que lleva marca: con sitio en el mapa, reciente e importante. */
export function conMarca(partida: Partida): Acontecimiento[] {
  const desde = Date.parse(partida.fecha) - DIAS * 86_400_000;
  return Object.values(partida.paises)
    .flatMap((estado) => estado.historial ?? [])
    .filter(
      (h) =>
        claseDe(h.tipo) !== 'decision' &&
        Date.parse(h.fecha) >= desde &&
        (h.pais === partida.jugador.paisId
          ? h.intensidad >= 2
          : importanciaDe(h, partida) >= IMPORTANTE),
    )
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
    .slice(0, MAXIMO);
}

export interface MarcasMapa {
  readonly elemento: HTMLElement;
  /** Han llegado noticias o ha cambiado el día: qué marcas hay. */
  refrescar(): void;
  /** El mapa se ha movido: dónde va cada una. */
  colocar(): void;
}

export function crearMarcas(
  mapa: MapaConPuntos,
  partida: Partida,
  abrir: (hecho: Acontecimiento) => void,
): MarcasMapa {
  const elemento = el('div', { class: 'marcas' });
  let marcas = new Map<
    string,
    { boton: HTMLElement; lat: number; lon: number; firma: string; puesto: number }
  >();
  const colocar = (): void => {
    for (const { boton, lat, lon, puesto } of marcas.values()) {
      const [punto] = mapa.puntosEnPantalla(lat, lon);
      boton.hidden = !punto;
      if (punto) {
        boton.style.transform = `translate(${Math.round(punto[0] + puesto * PASO)}px, ${Math.round(punto[1])}px)`;
      }
    }
  };
  return {
    elemento,
    colocar,
    refrescar() {
      const nuevas: typeof marcas = new Map();
      const enElSitio = new Map<string, number>();
      for (const hecho of conMarca(partida)) {
        const lugar = lugarDe(hecho);
        if (!lugar) continue;
        const sitio = `${lugar.lat},${lugar.lon}`;
        const puesto = enElSitio.get(sitio) ?? 0;
        enElSitio.set(sitio, puesto + 1);
        const firma = `${tonoDe(hecho)}${estaAbierta(hecho)}`;
        const antes = marcas.get(hecho.id);
        if (antes?.firma === firma) {
          nuevas.set(hecho.id, { ...antes, puesto });
          continue;
        }
        const titular = titularDe(hecho);
        const boton = el(
          'button',
          {
            class: 'marca',
            type: 'button',
            'data-clase': tonoDe(hecho),
            'data-abierta': String(estaAbierta(hecho)),
            'data-hecho': hecho.id,
            title: titular,
            'aria-label': t('juego.noticias.marca', { titular }),
          },
          el('span', { class: 'marca__disco' }, icono(iconoDelHecho(hecho))),
        );
        boton.addEventListener('click', () => {
          const actual = partida.paises[hecho.pais]?.historial?.find((h) => h.id === hecho.id);
          abrir(actual ?? hecho);
        });
        if (antes) antes.boton.replaceWith(boton);
        else {
          elemento.append(boton);
          // Cae en su sitio.
          void animar(
            boton.firstElementChild as HTMLElement,
            [
              { opacity: 0, scale: '2.2' },
              { opacity: 1, scale: '1' },
            ],
            320,
          );
        }
        nuevas.set(hecho.id, { boton, lat: lugar.lat, lon: lugar.lon, firma, puesto });
      }
      for (const [id, { boton }] of marcas) if (!nuevas.has(id)) boton.remove();
      marcas = nuevas;
      colocar();
    },
  };
}
