/**
 * Mapa de juego en Canvas (Fase 3): dibuja el mundo de 2010 a pantalla completa con la
 * proyección Miller y el nivel de detalle que toque según el zoom. Solo dibuja cuando algo
 * cambia, y se salta los países que quedan fuera de la vista.
 */
import {
  prepararAgua,
  zoomWeb,
  type CapaAgua,
  type ElementoAgua,
  type TopologiaAgua,
} from './agua';
import {
  camaraInicial,
  desplazar,
  encuadrar,
  interpolarCamara,
  zoomEn,
  copiasVisibles,
  caminoVisible,
  enlacesVisibles,
  saltoHasta,
  mundoAPantalla,
  limitar,
  rectanguloVisible,
  zoomRelativo,
  type Camara,
} from './camara';
import { superficieKm2, type Coloreado } from './capas';
import { mezclarHex } from './rampas';
import { coloresDelMapa } from './colores';
import { cajasSeCruzan, prepararFiguras, type Figura, type TopologiaMapa } from './geometria';
import { ALTO_MUNDO, ANCHO_MUNDO, crearProyeccion } from './proyeccion';
import { pintarNoche, type SolDelJuego } from './noche';
import { paisEnPunto, UMBRAL_PEQUENO_PX } from './seleccion';
import { Relieve } from './relieve';
import {
  ciudadEnPunto,
  ciudadVisible,
  colocarCiudades,
  zoomDeAparicion,
  SEPARACION_NOMBRE,
  type CandidatoCiudad,
  type Ciudad,
  type CiudadColocada,
  type ConjuntoCiudades,
} from './ciudades';
import {
  colocarNombresRegiones,
  prepararRegiones,
  opacidadRegiones,
  TAMANO_REGIONES_COMPLETAS_PX,
  regionEnPunto,
  VELOS_TONO,
  regionesVisibles,
  type CandidatoNombreRegion,
  type CapaRegionesPreparada,
  type RegionMapa,
  type TopologiaRegiones,
} from './regiones';
import { colocarRotulos, type Caja, type CandidatoRotulo } from './rotulos';

/** A partir de este zoom (relativo al mundo entero) se usa el nivel de detalle. */
export const ZOOM_DETALLE = 2.5;

/** Las regiones se descargan la primera vez que el zoom (relativo al mundo) llega a este valor. */
export const ZOOM_CARGA_REGIONES = 1.5;

/** Adónde ir desde el buscador (tarea f9-t2). Las regiones llevan su punto y su caja en grados. */
export type DestinoMapa =
  | { tipo: 'pais'; id: string }
  | {
      tipo: 'region';
      id: string;
      etiqueta: readonly [number, number];
      caja: readonly [number, number, number, number];
    }
  | { tipo: 'ciudad'; nombre: string; pais: string };

/** Duración de un viaje de la cámara, según lo lejos que esté (ms). */
const VIAJE_MINIMO_MS = 650;
const VIAJE_MAXIMO_MS = 1300;

/** Una región, tal como se la pasa el mapa a la interfaz. */
export interface RegionSenalada {
  id: string;
  pais: string;
  nombre: string;
  /** Superficie medida en el mapa, en km². */
  superficie: number;
}

/** Lo que se puede señalar o seleccionar en el mapa: un país, una región o una ciudad. */
export type Objetivo =
  | { tipo: 'pais'; id: string }
  | { tipo: 'region'; region: RegionSenalada }
  | { tipo: 'ciudad'; ciudad: Ciudad };

/** La misma letra que la interfaz (Inter, tarea f7-t1), con las del sistema de respaldo. */
const FUENTE_ROTULOS = "'Inter Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const DURACION_PULSO_MS = 520;
/** Latidos del contorno al llegar a un resultado del buscador (tarea f9-t4). */
export const LATIDOS_RESALTADO = 3;
/** Resolución del terreno respecto a la pantalla (el relieve usa 0,75). */
const NITIDEZ_TERRENO = 0.4;
/** Cambio de capa: los colores pasan de una capa a otra en este tiempo (tarea f6-t4). */
const DURACION_CAMBIO_CAPA_MS = 450;
/** Ancho en píxeles de la imagen de la noche (un grado de longitud por píxel). */
const ANCHO_IMAGEN_NOCHE = 360;

/** Color del contorno del país del jugador (tarea f10-t3). */
export const COLOR_JUGADOR = '#8fd3ff';

/** El país seleccionado «se levanta» en este tiempo y proyecta su sombra. */
const DURACION_ELEVACION_MS = 240;
/**
 * Volumen sin 3D (tarea f6-t4): borde claro al noroeste de cada país y oscuro al sureste, como
 * si la luz viniera de arriba a la izquierda. Medidas en píxeles de pantalla.
 */
const BISEL_PX = 1.1;
const GROSOR_BISEL_PX = 2.2;
const DURACION_FUNDIDO_REGIONES_MS = 400;
const LETRA_CAPITAL = 12;
const LETRA_CIUDAD = 11;
const LETRA_REGION = 11;
const FUENTE_REGION = `italic 500 ${LETRA_REGION}px ${FUENTE_ROTULOS}`;
const fuenteCiudad = (capital: boolean): string =>
  capital ? `600 ${LETRA_CAPITAL}px ${FUENTE_ROTULOS}` : `500 ${LETRA_CIUDAD}px ${FUENTE_ROTULOS}`;

export interface Estilo {
  fondo: string;
  oceano: string;
  /** Lagos y ríos. */
  agua: string;
  zona: string;
  borde: string;
  /** Colores de país; colores.ts reparte uno a cada país sin repetir entre vecinos. */
  paleta: readonly string[];
}

interface Nivel {
  figuras: { paises: Figura[]; zonas: Figura[] };
  caminos: Map<Figura, Path2D>;
}

export interface Estadisticas {
  /** Fotogramas dibujados en el último segundo. */
  fps: number;
  /** Lo que tardó el último dibujo, en milisegundos. */
  msUltimo: number;
  nivel: 'mundo' | 'detalle';
}

function crearNivel(topo: TopologiaMapa): Nivel {
  return { figuras: prepararFiguras(topo), caminos: new Map() };
}

export class MapaMundo {
  readonly lienzo: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private camara: Camara;
  private dpr = 1;
  private mundo: Nivel | null = null;
  private colores = new Map<string, string>();
  /** Nombres de los países (los pone la pantalla del mapa al cargar los datos). */
  private nombresPaises = new Map<string, string>();
  private nombresCortos = new Map<string, string>();
  private readonly anchosTexto = new Map<string, number>();
  private relieve: Relieve | null = null;
  /** Terreno bajo los países (tarea f6-t3): bosques, desiertos, hielo y mar profundo. */
  private terreno: Relieve | null = null;
  /** Cuánto se ve el terreno bajo los colores de los países, de 0 a 1 (Ajustes). */
  private intensidadTerreno = 0.7;
  private agua: CapaAgua | null = null;
  /** Ciudades con su posición en coordenadas de mundo. */
  private ciudades: { ciudad: Ciudad; x: number; y: number }[] = [];
  private readonly caminosAgua = new Map<ElementoAgua, Path2D>();
  /** Animación en curso (zoom suave o inercia); se cancela al tocar el mapa. */
  private animacion: number | null = null;
  private readonly sinMovimiento =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private detalle: Nivel | null = null;
  private cargandoDetalle = false;
  private dibujoPendiente = false;
  private readonly marcas: number[] = [];
  private msUltimo = 0;
  private nivelActual: 'mundo' | 'detalle' = 'mundo';
  private readonly observador: ResizeObserver;
  /** Se llama después de cada dibujo (p. ej. para el medidor de fps). */
  alDibujar: ((estadisticas: Estadisticas) => void) | null = null;
  /** País o ciudad bajo el ratón (o null) y posición del ratón en la pantalla del mapa. */
  alSenalar: ((objetivo: Objetivo | null, x: number, y: number) => void) | null = null;
  /** País o ciudad seleccionados con un clic (o null al hacer clic en el mar). */
  alSeleccionar: ((objetivo: Objetivo | null) => void) | null = null;
  private senalado: string | null = null;
  private ciudadSenalada: Ciudad | null = null;
  private ciudadSeleccionada: Ciudad | null = null;
  /** Regiones de 2010 (Fase 5): se descargan al acercarse. */
  private regiones: CapaRegionesPreparada | null = null;
  /** Quienes esperan a que se descarguen (pedirRegiones). */
  private readonly esperanRegiones: {
    listo: (capa: CapaRegionesPreparada) => void;
    fallo: (error: unknown) => void;
  }[] = [];
  private cargandoRegiones = false;
  /** Región que se seleccionará en cuanto se descarguen las regiones (buscador). */
  private regionPendiente: string | null = null;
  /** Lo que se hace al seleccionar la región pendiente (resaltarla y avisar). */
  private alLlegarPendiente: (() => void) | null = null;
  private readonly caminosRegion = new Map<string, Path2D>();
  private readonly fronterasRegion = new Map<string, Path2D>();
  /** Países que muestran sus regiones en el último fotograma, con su opacidad (0 a 1). */
  private paisesConRegiones = new Map<string, number>();
  /** Momento en que se cargaron las regiones, para que aparezcan con un fundido. */
  private inicioRegiones = 0;
  private regionSenalada: RegionMapa | null = null;
  private regionSeleccionada: RegionMapa | null = null;
  /** Ciudades dibujadas en el último fotograma, con su posición en pantalla. */
  private ciudadesDibujadas: CiudadColocada[] = [];
  /** Momento en que empezó el pulso de la selección (animación de la tarea f4-t4). */
  private inicioPulso: number | null = null;
  /** Veces que late el pulso de la selección: 1, o LATIDOS_RESALTADO tras el buscador. */
  private latidos = 1;
  private pedirDibujoSiguiente = false;
  /** Última posición del ratón sin pulsar y la cámara con la que se miró qué había debajo. */
  private raton: [number, number] | null = null;
  private camaraSenalada: Camara | null = null;
  private seleccionado: string | null = null;
  /** País del jugador en una partida (tarea f10-t3): siempre lleva un contorno propio. */
  private jugador: string | null = null;
  /**
   * Sombra de la noche (tarea f11-t4): imagen del mundo para el Sol sobre el meridiano 0, que se
   * desplaza con la longitud del Sol; se rehace solo cuando cambia la declinación.
   */
  private noche: {
    imagen: HTMLCanvasElement;
    declinacion: number;
    umbral: number;
    longitud: number;
  } | null = null;
  private readonly proyeccion = crearProyeccion();
  /** Capa de datos activa (Fase 6); null es la capa política, con un color por país. */
  private coloreado: Coloreado | null = null;
  /** Cambio de capa en curso: colores y opacidad de antes y cuándo empezó (tarea f6-t4). */
  private cambioCapa: { desde: Map<string, string>; opacidad: number; inicio: number } | null =
    null;
  /** Avance del cambio de capa con que aparecen las regiones de una capa por región. */
  private avanceRegiones = 1;
  /** Momento en que se seleccionó el país que se ve levantado. */
  private inicioElevacion = 0;
  /** Color de cada región en la capa activa (se calcula la primera vez que se dibuja). */
  private coloresRegion = new Map<string, string | null>();
  /** Superficie de cada región en km² (para la densidad de población por región). */
  private readonly superficiesRegion = new Map<string, number>();

  constructor(
    private readonly contenedor: HTMLElement,
    private readonly urls: {
      mundo: string;
      detalle: string;
      relieve?: string;
      /** Carpeta de las teselas del terreno (colores de la tierra y profundidad del mar). */
      terreno?: string;
      agua?: string;
      ciudades?: string;
      regiones?: string;
      /** Color de cada país, calculado de antemano por 19-colores-pais.ts (ajuste f7-a3). */
      colores?: string;
    },
    private readonly estilo: Estilo,
  ) {
    this.lienzo = document.createElement('canvas');
    this.lienzo.className = 'mapa__lienzo';
    this.ctx = this.lienzo.getContext('2d', { alpha: false })!;
    contenedor.appendChild(this.lienzo);
    this.camara = camaraInicial(contenedor.clientWidth || 1, contenedor.clientHeight || 1);
    // Cuando llega la letra Inter, los nombres miden otra cosa: se vuelven a medir y a colocar.
    document.fonts?.addEventListener?.('loadingdone', this.alCargarLetra);
    this.observador = new ResizeObserver(() => this.ajustarTamano());
    this.observador.observe(contenedor);
    this.ajustarTamano();
  }

  private readonly alCargarLetra = (): void => {
    this.anchosTexto.clear();
    this.pedirDibujo();
  };

  /** Descarga el nivel «mundo» y dibuja. El de detalle se descarga cuando hace falta. */
  async iniciar(): Promise<void> {
    if (this.urls.relieve) {
      // El relieve es decorativo: si no carga, el mapa funciona igual.
      Relieve.cargar(this.urls.relieve, () => this.pedirDibujo())
        .then((relieve) => {
          this.relieve = relieve;
          this.pedirDibujo();
        })
        .catch(() => undefined);
    }
    if (this.urls.terreno) {
      // También decorativo: sin terreno, los países se pintan con colores lisos.
      // Va debajo de colores semitransparentes: basta con teselas algo más pequeñas, que
      // ocupan menos memoria gráfica junto a las del relieve.
      Relieve.cargar(this.urls.terreno, () => this.pedirDibujo(), 'terreno.json', NITIDEZ_TERRENO)
        .then((terreno) => {
          this.terreno = terreno;
          this.pedirDibujo();
        })
        .catch(() => undefined);
    }
    if (this.urls.ciudades) {
      // Capitales y ciudades: también son un añadido; sin ellas el mapa sigue funcionando.
      fetch(this.urls.ciudades)
        .then((r) => (r.ok ? (r.json() as Promise<ConjuntoCiudades>) : Promise.reject(new Error())))
        .then((conjunto) => {
          this.ciudades = conjunto.ciudades.flatMap((ciudad) => {
            const punto = this.proyeccion([ciudad.lon, ciudad.lat]);
            return punto ? [{ ciudad, x: punto[0], y: punto[1] }] : [];
          });
          this.pedirDibujo();
        })
        .catch(() => undefined);
    }
    if (this.urls.agua) {
      fetch(this.urls.agua)
        .then((r) => (r.ok ? (r.json() as Promise<TopologiaAgua>) : Promise.reject(new Error())))
        .then((topo) => {
          this.agua = prepararAgua(topo);
          this.pedirDibujo();
        })
        .catch(() => undefined);
    }
    const [topo, guardados] = await Promise.all([
      this.descargar(this.urls.mundo),
      this.urls.colores
        ? fetch(this.urls.colores)
            .then((r) =>
              r.ok
                ? (r.json() as Promise<{ colores: Record<string, string> }>)
                : Promise.reject(new Error()),
            )
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    // Si faltara el archivo, se calculan aquí (es más lento: medio segundo).
    this.colores = guardados ? new Map(Object.entries(guardados.colores)) : coloresDelMapa(topo);
    this.mundo = crearNivel(topo);
    this.pedirDibujo();
  }

  /** Color de un país en el mapa político (para el fondo de sus retratos, tarea f8-t3). */
  colorDePais(id: string): string | undefined {
    return this.colores.get(id);
  }

  /** Detiene la animación en curso (al empezar un gesto nuevo). */
  detenerAnimacion(): void {
    if (this.animacion !== null) cancelAnimationFrame(this.animacion);
    this.animacion = null;
  }

  /** Zoom animado (doble toque, teclado) manteniendo fijo el punto (x, y). */
  alPedirZoom = (factor: number, x: number, y: number): void => {
    this.detenerAnimacion();
    const inicio = this.camara;
    if (this.sinMovimiento) {
      this.vista = zoomEn(inicio, factor, x, y);
      return;
    }
    const duracion = 260;
    const t0 = performance.now();
    const paso = (ahora: number): void => {
      const t = Math.min(1, (ahora - t0) / duracion);
      const suave = 1 - (1 - t) ** 3;
      this.vista = zoomEn(inicio, factor ** suave, x, y);
      this.animacion = t < 1 ? requestAnimationFrame(paso) : null;
    };
    this.animacion = requestAnimationFrame(paso);
  };

  /** Inercia al soltar un arrastre: el mapa sigue un poco y se frena (velocidad en px/ms). */
  alSoltar = (vx: number, vy: number): void => {
    this.detenerAnimacion();
    if (this.sinMovimiento || Math.hypot(vx, vy) < 0.15) return;
    let ultimo = performance.now();
    let velocidad: [number, number] = [vx, vy];
    const paso = (ahora: number): void => {
      const dt = Math.min(48, ahora - ultimo);
      ultimo = ahora;
      this.vista = desplazar(this.camara, velocidad[0] * dt, velocidad[1] * dt);
      const freno = 0.994 ** dt;
      velocidad = [velocidad[0] * freno, velocidad[1] * freno];
      this.animacion = Math.hypot(...velocidad) > 0.02 ? requestAnimationFrame(paso) : null;
    };
    this.animacion = requestAnimationFrame(paso);
  };

  alEmpezarGesto = (): void => this.detenerAnimacion();

  /** País en un punto de la pantalla del mapa (o null si es mar). */
  paisEn(px: number, py: number): string | null {
    const nivel =
      this.detalle && zoomRelativo(this.camara) >= ZOOM_DETALLE ? this.detalle : this.mundo;
    if (!nivel) return null;
    const x = this.camara.cx + (px - this.camara.ancho / 2) / this.camara.k;
    const y = this.camara.cy + (py - this.camara.alto / 2) / this.camara.k;
    return paisEnPunto(nivel.figuras.paises, x, y, this.camara.k, (punto) => {
      const lugar = this.proyeccion.invert?.(punto);
      return lugar ? [lugar[0], lugar[1]] : null;
    });
  }

  /**
   * Región en un punto de la pantalla del mapa, si su país muestra ya sus regiones (está
   * grande en pantalla); null si no.
   */
  regionEn(px: number, py: number, pais: string | null = this.paisEn(px, py)): RegionMapa | null {
    if (!pais || !this.regiones || !this.paisesConRegiones.has(pais)) return null;
    const x = this.camara.cx + (px - this.camara.ancho / 2) / this.camara.k;
    const y = this.camara.cy + (py - this.camara.alto / 2) / this.camara.k;
    return regionEnPunto(this.regiones.porPais.get(pais) ?? [], x, y, (punto) => {
      const lugar = this.proyeccion.invert?.(punto);
      return lugar ? [lugar[0], lugar[1]] : null;
    });
  }

  /** El ratón se mueve sobre el mapa (sin pulsar); null si sale del mapa. */
  alPasar = (x: number | null, y: number | null): void => {
    const dentro = x !== null && y !== null;
    // Las ciudades están encima de todo; después, las regiones (al acercarse) y los países.
    const ciudad = dentro ? this.ciudadEn(x, y) : null;
    const pais = dentro && !ciudad ? this.paisEn(x, y) : null;
    const region = dentro && pais ? this.regionEn(x, y, pais) : null;
    const id = region ? null : pais;
    this.raton = dentro ? [x, y] : null;
    this.camaraSenalada = this.camara;
    if (id !== this.senalado || ciudad !== this.ciudadSenalada || region !== this.regionSenalada) {
      this.senalado = id;
      this.ciudadSenalada = ciudad;
      this.regionSenalada = region;
      this.lienzo.style.cursor = id || ciudad || region ? 'pointer' : '';
      this.pedirDibujo();
    }
    const objetivo: Objetivo | null = ciudad
      ? { tipo: 'ciudad', ciudad }
      : region
        ? { tipo: 'region', region: this.senalarRegion(region) }
        : id
          ? { tipo: 'pais', id }
          : null;
    this.alSenalar?.(objetivo, x ?? 0, y ?? 0);
  };

  /** Lo que hay en un punto de la pantalla del mapa: ciudad, región o país (o null si es mar). */
  objetivoEn(x: number, y: number): Objetivo | null {
    const ciudad = this.ciudadEn(x, y);
    if (ciudad) return { tipo: 'ciudad', ciudad };
    const pais = this.paisEn(x, y);
    if (!pais) return null;
    const region = this.regionEn(x, y, pais);
    return region
      ? { tipo: 'region', region: this.senalarRegion(region) }
      : { tipo: 'pais', id: pais };
  }

  /** Lleva el punto (x, y) de la pantalla al centro, con un desplazamiento suave. */
  centrarEn(x: number, y: number): void {
    this.detenerAnimacion();
    const inicio = this.camara;
    const dx = inicio.ancho / 2 - x;
    const dy = inicio.alto / 2 - y;
    if (this.sinMovimiento) {
      this.vista = desplazar(inicio, dx, dy);
      return;
    }
    const t0 = performance.now();
    const paso = (ahora: number): void => {
      const t = Math.min(1, (ahora - t0) / 320);
      const suave = 1 - (1 - t) ** 3;
      this.vista = desplazar(inicio, dx * suave, dy * suave);
      this.animacion = t < 1 ? requestAnimationFrame(paso) : null;
    };
    this.animacion = requestAnimationFrame(paso);
  }

  /** Vuelve a la vista del mundo entero. */
  verMundo(): void {
    this.detenerAnimacion();
    this.vista = camaraInicial(this.camara.ancho, this.camara.alto);
  }

  /** Dónde cae un punto del mundo en la pantalla (tarea f23-t4): en ninguna parte, una o varias. */
  puntosEnPantalla(lat: number, lon: number): [number, number][] {
    const mundo = this.proyeccion([lon, lat]);
    if (!mundo) return [];
    const { camara } = this;
    return copiasVisibles(camara)
      .map((copia) => mundoAPantalla(camara, mundo[0] + copia, mundo[1]))
      .filter(([x, y]) => x > -20 && y > -20 && x < camara.ancho + 20 && y < camara.alto + 20);
  }

  /** El punto de un país en el mundo (el de su rótulo). */
  private centroDe(pais: string): readonly [number, number] | null {
    const figura = this.mundo?.figuras.paises.find((f) => f.id === pais);
    if (!figura) return null;
    const [x0, y0, x1, y1] = figura.caja;
    return figura.etiqueta ?? [(x0 + x1) / 2, (y0 + y1) / 2];
  }

  /**
   * Las líneas de un punto a un país (tarea f28-t4), en la pantalla: una por cada vez que se ve el
   * mundo, y por el lado más corto (de Estados Unidos a Japón, por el Pacífico).
   */
  enlacesEnPantalla(
    desde: { lat: number; lon: number },
    pais: string,
  ): [[number, number], [number, number]][] {
    const a = this.proyeccion([desde.lon, desde.lat]);
    const b = this.centroDe(pais);
    if (!a || !b) return [];
    return enlacesVisibles(this.camara, a, b);
  }

  /** Un camino por varios sitios ([longitud, latitud]), en la pantalla: las rutas por mar (tarea f57-a8). */
  caminoEnPantalla(sitios: readonly (readonly [number, number])[]): [number, number][] | null {
    const puntos = sitios.flatMap((x) => {
      const p = this.proyeccion([...x]);
      return p ? [p] : [];
    });
    return puntos.length > 1 ? caminoVisible(this.camara, puntos) : null;
  }

  /** Lo mismo, entre dos países (tarea f47-t3). */
  enlacesDePaises(de: string, a: string): [[number, number], [number, number]][] {
    const [desde, hasta] = [this.centroDe(de), this.centroDe(a)];
    return desde && hasta ? enlacesVisibles(this.camara, desde, hasta) : [];
  }

  /**
   * Dónde se ven en la pantalla las etiquetas de dos regiones de un país (tarea f36-t3); nada si el país
   * se ve de lejos, sin sus regiones.
   */
  enlacesDeRegiones(de: string, a: string): [[number, number], [number, number]][] {
    const [desde, hasta] = [this.regiones?.porId.get(de), this.regiones?.porId.get(a)];
    if (!desde || !hasta || (this.paisesConRegiones.get(desde.pais) ?? 0) < 0.4) return [];
    return enlacesVisibles(this.camara, desde.etiqueta, hasta.etiqueta);
  }
  /** Lo mismo, entre dos ciudades de un país: [longitud, latitud] (tarea f44-t3). */
  enlacesDeNudos(
    pais: string,
    de: readonly [number, number],
    a: readonly [number, number],
  ): [[number, number], [number, number]][] {
    if ((this.paisesConRegiones.get(pais) ?? 0) < 0.4) return [];
    const [desde, hasta] = [this.proyeccion([...de]), this.proyeccion([...a])];
    return desde && hasta ? enlacesVisibles(this.camara, desde, hasta) : [];
  }
  /**
   * Lleva el mapa a la parte principal de un país (sin sus islas lejanas), tan cerca como para que se
   * vean sus regiones. `caja`: x, y, ancho y alto, en coordenadas de mundo.
   */
  encuadrarRegiones(
    pais: string,
    [x, y, ancho, alto]: readonly [number, number, number, number],
  ): void {
    const figura = this.mundo?.figuras.paises.find((f) => f.id === pais);
    if (!figura) return;
    const vista = this.encuadrarALaVista([x, y, x + ancho, y + alto], 0.05);
    const cerca = TAMANO_REGIONES_COMPLETAS_PX / Math.sqrt(figura.area);
    if (vista.k >= cerca) return this.volarA(vista);
    const camara = this.camara;
    this.volarA(this.aLaVista({ ...camara, cx: x + ancho / 2, cy: y + alto / 2, k: cerca }));
  }
  /** Encuadra un punto (o un país) y varios países a la vez, sin seleccionar ninguno (tarea f28-t4). */
  encuadrarEnlaces(desde: { lat: number; lon: number } | string, paises: readonly string[]): void {
    const a =
      typeof desde === 'string' ? this.centroDe(desde) : this.proyeccion([desde.lon, desde.lat]);
    if (!a) return;
    const puntos = paises.flatMap((pais) => {
      const b = this.centroDe(pais);
      return b ? [[a[0] + saltoHasta(a[0], b[0]), b[1]] as const] : [];
    });
    const xs = [a[0], ...puntos.map(([x]) => x)];
    const ys = [a[1], ...puntos.map(([, y]) => y)];
    const caja = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
    // (Con aire alrededor: las curvas suben más que sus extremos.)
    const aire = Math.max(12, 0.12 * (caja[2] - caja[0]));
    this.volarA(
      this.encuadrarALaVista(
        [caja[0] - aire, caja[1] - 1.5 * aire, caja[2] + aire, caja[3] + aire],
        0.06,
      ),
    );
  }

  /** Ciudades del mapa (para el buscador). */
  get listaCiudades(): readonly Ciudad[] {
    return this.ciudades.map(({ ciudad }) => ciudad);
  }

  /**
   * Viaje de la cámara hasta otra vista: se aleja si el destino está lejos y vuelve a
   * acercarse (al instante si se pide reducir el movimiento). Al llegar, `alLlegar`.
   */
  volarA(destino: Camara, alLlegar?: () => void): void {
    this.detenerAnimacion();
    const inicio = this.camara;
    const fin = limitar({ ...destino, ancho: inicio.ancho, alto: inicio.alto });
    if (this.sinMovimiento) {
      this.vista = fin;
      alLlegar?.();
      return;
    }
    // Más largo cuanto más cambia la vista (en pantallas de distancia y en saltos de zoom).
    const pantallas =
      Math.hypot(fin.cx - inicio.cx, fin.cy - inicio.cy) * Math.min(inicio.k, fin.k);
    const saltos = Math.abs(Math.log2(fin.k / inicio.k));
    const duracion = Math.min(
      VIAJE_MAXIMO_MS,
      VIAJE_MINIMO_MS + 90 * Math.log2(1 + pantallas / inicio.ancho) + 60 * saltos,
    );
    const t0 = performance.now();
    const paso = (ahora: number): void => {
      const t = Math.min(1, (ahora - t0) / duracion);
      // Suave al salir y al llegar.
      const suave = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      this.vista = interpolarCamara(inicio, fin, suave);
      if (t < 1) this.animacion = requestAnimationFrame(paso);
      else {
        this.animacion = null;
        alLlegar?.();
      }
    };
    this.animacion = requestAnimationFrame(paso);
  }

  /**
   * Los píxeles del mapa que tapan los paneles por la izquierda (el despacho, tarea f22-t1): lo que
   * se busca queda en el centro de lo que se ve.
   */
  tapadoIzquierda = 0;
  /** Y por la derecha (la ficha del país), si queda sitio. */
  tapadoDerecha = 0;

  /** De qué píxel a qué píxel se ve el mapa (la ficha solo cuenta si queda sitio sin ella). */
  private get libre(): { desde: number; hasta: number } {
    const { ancho } = this.camara;
    const desde = Math.min(this.tapadoIzquierda, Math.max(0, ancho - 200));
    const hasta = ancho - this.tapadoDerecha;
    return { desde, hasta: hasta - desde >= 260 ? hasta : ancho };
  }

  /** Encuadra una caja del mundo en la parte del mapa que se ve. */
  private encuadrarALaVista(
    caja: readonly [number, number, number, number],
    margen: number,
  ): Camara {
    const camara = this.camara;
    const libre = this.libre.hasta - this.libre.desde;
    const vista = encuadrar({ ...camara, ancho: libre }, caja, margen);
    return this.aLaVista({ ...vista, ancho: camara.ancho });
  }

  /** La misma cámara, con su centro en el centro de lo que se ve. */
  private aLaVista(camara: Camara): Camara {
    const { desde, hasta } = this.libre;
    return { ...camara, cx: camara.cx - ((desde + hasta) / 2 - camara.ancho / 2) / camara.k };
  }

  /** Mueve el mapa si un país queda detrás del despacho; sin seleccionarlo ni cambiar el zoom. */
  descubrirPais(id: string): void {
    const etiqueta = this.mundo?.figuras.paises.find((f) => f.id === id)?.etiqueta;
    if (!etiqueta) return;
    const camara = this.camara;
    const x = (etiqueta[0] - camara.cx) * camara.k + camara.ancho / 2;
    if (x > this.libre.desde + 40 && x < this.libre.hasta - 40) return;
    this.volarA(this.aLaVista({ ...camara, cx: etiqueta[0], cy: etiqueta[1] }));
  }

  /** Va hasta un país, una región o una ciudad y lo selecciona (buscador, tarea f9-t2). */
  irA(destino: DestinoMapa, alLlegar?: () => void): void {
    const llegar = (): void => {
      this.resaltarSeleccion();
      alLlegar?.();
    };
    const camara = this.camara;
    if (destino.tipo === 'pais') {
      const figura = this.mundo?.figuras.paises.find((f) => f.id === destino.id);
      if (!figura) {
        this.seleccionar(destino.id);
        return;
      }
      let caja = figura.caja;
      // Los que cruzan el antimeridiano (Rusia, Fiyi…): una caja centrada en su etiqueta.
      if (caja[2] - caja[0] > ANCHO_MUNDO * 0.5 && figura.etiqueta) {
        const [ex] = figura.etiqueta;
        caja = [ex - ANCHO_MUNDO * 0.2, caja[1], ex + ANCHO_MUNDO * 0.2, caja[3]];
      }
      this.volarA(this.encuadrarALaVista(caja, 0.16), () => {
        this.seleccionar(destino.id);
        llegar();
      });
      return;
    }
    if (destino.tipo === 'region') {
      const [lon0, lat0, lon1, lat1] = destino.caja;
      const centro = this.proyeccion([destino.etiqueta[0], destino.etiqueta[1]]);
      const a = this.proyeccion([lon0, lat1]);
      const b = this.proyeccion([lon1, lat0]);
      if (!centro || !a || !b) return;
      // Si la caja cruza el antimeridiano, una caja pequeña alrededor de la etiqueta.
      const caja: [number, number, number, number] =
        lon0 <= lon1 ? [a[0], a[1], b[0], b[1]] : [centro[0] - 20, a[1], centro[0] + 20, b[1]];
      this.volarA(this.encuadrarALaVista(caja, 0.2), () => {
        if (this.regiones) {
          this.seleccionarRegion(destino.id);
          llegar();
        } else {
          // Se seleccionará cuando lleguen (la carga se pide al dibujar).
          this.regionPendiente = destino.id;
          this.alLlegarPendiente = llegar;
          this.pedirDibujo();
        }
      });
      return;
    }
    const encontrada = this.ciudades.find(
      ({ ciudad }) => ciudad.nombre === destino.nombre && ciudad.pais === destino.pais,
    );
    if (!encontrada) return;
    // Lo bastante cerca para que se vea su nombre (y nunca más lejos de lo que ya estaba).
    const zoomWebDestino = Math.max(zoomDeAparicion(encontrada.ciudad) + 0.6, 5.2);
    const k = Math.max(camara.k, (256 * 2 ** zoomWebDestino) / ANCHO_MUNDO);
    this.volarA(this.aLaVista({ ...camara, cx: encontrada.x, cy: encontrada.y, k }), () => {
      this.seleccionarCiudad(encontrada.ciudad);
      llegar();
    });
  }

  /** Clic sin arrastre: selecciona la ciudad, la región o el país (o nada si es mar). */
  alTocar = (x: number, y: number): void => {
    const ciudad = this.ciudadEn(x, y);
    if (ciudad) {
      this.seleccionarCiudad(ciudad);
      return;
    }
    const pais = this.paisEn(x, y);
    const region = this.regionEn(x, y, pais);
    if (region) this.seleccionarRegion(region.id);
    else this.seleccionar(pais);
  };

  /** Ciudad dibujada en un punto de la pantalla del mapa (o null). */
  ciudadEn(px: number, py: number): Ciudad | null {
    return ciudadEnPunto(this.ciudadesDibujadas, px, py)?.ciudad ?? null;
  }

  /** ¿Hay en el mapa algún país sin color en esta capa? (para la muestra «sin datos»). */
  hayPaisesSinDatos(coloreado: Coloreado): boolean {
    return (this.mundo?.figuras.paises ?? []).some((figura) => !coloreado.colores.has(figura.id));
  }

  /** Cuánto se ve el terreno bajo los países (0: colores lisos; 1: terreno muy visible). */
  set terrenoVisible(intensidad: number) {
    this.intensidadTerreno = Math.min(1, Math.max(0, intensidad));
    this.pedirDibujo();
  }

  /**
   * Opacidad de los colores de los países sobre el terreno: en la capa política se ve bastante
   * terreno; en las de datos, menos, para que los colores de la leyenda se lean bien.
   */
  private opacidadPaises(): number {
    if (!this.terreno) return 1;
    const i = this.intensidadTerreno;
    return this.coloreado ? 1 - 0.3 * i : 1 - 0.55 * i;
  }

  /** Capa de datos que se pinta (o null para volver a la capa política). */
  set capa(coloreado: Coloreado | null) {
    // Transición: cada país pasa de su color de antes al nuevo (sin ella si se pide menos
    // movimiento o si el mapa aún no está).
    if (!this.sinMovimiento && this.mundo && coloreado !== this.coloreado) {
      const desde = new Map<string, string>();
      for (const figura of this.mundo.figuras.paises)
        desde.set(figura.id, this.colorPais(figura.id));
      this.cambioCapa = { desde, opacidad: this.opacidadPaises(), inicio: performance.now() };
    }
    this.coloreado = coloreado;
    this.coloresRegion = new Map();
    this.pedirDibujo();
  }

  /** Color de un país en la capa activa (la política o una de datos). */
  private colorPais(id: string): string {
    const capa = this.coloreado;
    return capa
      ? (capa.colores.get(id) ?? capa.sinDatos)
      : (this.colores.get(id) ?? this.estilo.paleta[0]!);
  }

  /** Avance del cambio de capa (de 0 a 1, suavizado); 1 si no hay ninguno. */
  private avanceCambioCapa(): number {
    if (!this.cambioCapa) return 1;
    const t = Math.min(1, (performance.now() - this.cambioCapa.inicio) / DURACION_CAMBIO_CAPA_MS);
    if (t >= 1) {
      this.cambioCapa = null;
      return 1;
    }
    this.pedirDibujoSiguiente = true;
    return t * t * (3 - 2 * t);
  }

  /** La región tal como se pasa a la interfaz, con su superficie medida en el mapa. */
  private senalarRegion(region: RegionMapa): RegionSenalada {
    let superficie = this.superficiesRegion.get(region.id);
    if (superficie === undefined) {
      superficie = superficieKm2(region.forma);
      this.superficiesRegion.set(region.id, superficie);
    }
    return { id: region.id, pais: region.pais, nombre: region.nombre, superficie };
  }

  set nombres(nombres: Map<string, string>) {
    this.nombresPaises = nombres;
    this.pedirDibujo();
  }

  /**
   * Sol del juego para la noche y el día sobre el mapa (tarea f11-t4 y ajuste f11-a1), o null
   * para no enseñarlos. La imagen de la sombra se hace una vez (el Sol del juego no tiene
   * estaciones); después solo se desplaza, y el mapa solo se redibuja si se ha movido de verdad.
   */
  set solDelJuego(sol: SolDelJuego | null) {
    if (sol === null) {
      if (this.noche) {
        this.noche = null;
        this.pedirDibujo();
      }
      return;
    }
    let noche = this.noche;
    if (!noche || noche.declinacion !== sol.declinacion || noche.umbral !== sol.umbral) {
      const imagen = noche?.imagen ?? document.createElement('canvas');
      imagen.width = ANCHO_IMAGEN_NOCHE;
      imagen.height = Math.round((ANCHO_IMAGEN_NOCHE * ALTO_MUNDO) / ANCHO_MUNDO);
      const pincel = imagen.getContext('2d');
      if (!pincel) return;
      const datos = pincel.createImageData(imagen.width, imagen.height);
      pintarNoche(datos.data, imagen.width, imagen.height, sol, (fila) => {
        const y = ((fila + 0.5) / imagen.height) * ALTO_MUNDO;
        return this.proyeccion.invert?.([ANCHO_MUNDO / 2, y])?.[1] ?? 0;
      });
      pincel.putImageData(datos, 0, 0);
      noche = { imagen, declinacion: sol.declinacion, umbral: sol.umbral, longitud: Number.NaN };
      this.noche = noche;
    }
    // Un grado de longitud son menos de 3 px del mundo a escala 1: por debajo, no se redibuja.
    if (!(Math.abs(noche.longitud - sol.longitud) < 0.75)) {
      noche.longitud = sol.longitud;
      this.pedirDibujo();
    }
  }

  /** País del jugador (o null en el mapa libre): se destaca con un contorno azul claro. */
  set paisJugador(id: string | null) {
    this.jugador = id;
    this.pedirDibujo();
  }

  get paisJugador(): string | null {
    return this.jugador;
  }

  /** Formas cortas de los nombres largos («Rep. Checa»), para cuando el entero no cabe. */
  set nombresAbreviados(nombres: Map<string, string>) {
    this.nombresCortos = nombres;
    this.pedirDibujo();
  }

  get paisSeleccionado(): string | null {
    return this.seleccionado;
  }

  /** ¿Hay un país, una región o una ciudad seleccionados? */
  get haySeleccion(): boolean {
    return (
      this.seleccionado !== null ||
      this.ciudadSeleccionada !== null ||
      this.regionSeleccionada !== null
    );
  }

  seleccionar(id: string | null): void {
    if (id === this.seleccionado && this.ciudadSeleccionada === null && !this.regionSeleccionada) {
      return;
    }
    this.seleccionado = id;
    this.ciudadSeleccionada = null;
    this.regionSeleccionada = null;
    this.inicioPulso = id && !this.sinMovimiento ? performance.now() : null;
    this.latidos = 1;
    this.inicioElevacion = performance.now();
    this.pedirDibujo();
    this.alSeleccionar?.(id ? { tipo: 'pais', id } : null);
  }

  /** Selecciona una región por su identificador (si las regiones ya están cargadas). */
  seleccionarRegion(id: string): void {
    const region = this.regiones?.porId.get(id);
    if (!region || region === this.regionSeleccionada) return;
    this.seleccionado = null;
    this.ciudadSeleccionada = null;
    this.regionSeleccionada = region;
    this.inicioPulso = this.sinMovimiento ? null : performance.now();
    this.latidos = 1;
    this.pedirDibujo();
    this.alSeleccionar?.({
      tipo: 'region',
      region: this.senalarRegion(region),
    });
  }

  seleccionarCiudad(ciudad: Ciudad): void {
    if (ciudad === this.ciudadSeleccionada) return;
    this.seleccionado = null;
    this.regionSeleccionada = null;
    this.ciudadSeleccionada = ciudad;
    this.inicioPulso = this.sinMovimiento ? null : performance.now();
    this.latidos = 1;
    this.pedirDibujo();
    this.alSeleccionar?.({ tipo: 'ciudad', ciudad });
  }

  /** Círculo alrededor de un país que en pantalla es demasiado pequeño para verse resaltado. */
  private anillo(figura: Figura, camara: Camara, color: string): void {
    const [x0, y0, x1, y1] = figura.caja;
    if (!figura.etiqueta || Math.max(x1 - x0, y1 - y0) * camara.k >= UMBRAL_PEQUENO_PX) return;
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(figura.etiqueta[0], figura.etiqueta[1], 7 / camara.k, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 / camara.k;
    ctx.stroke();
  }

  /**
   * Latido en curso del pulso de la selección: su progreso (0 a 1) y su fuerza (cada latido,
   * más suave que el anterior), o null si ya terminó.
   */
  private latidoActual(): { progreso: number; fuerza: number } | null {
    if (this.inicioPulso === null) return null;
    const transcurrido = (performance.now() - this.inicioPulso) / DURACION_PULSO_MS;
    if (transcurrido >= this.latidos) {
      this.inicioPulso = null;
      this.latidos = 1;
      return null;
    }
    const latido = Math.floor(transcurrido);
    return { progreso: transcurrido - latido, fuerza: 1 - latido / (this.latidos + 1) };
  }

  /**
   * Resalta lo seleccionado al llegar desde el buscador (tarea f9-t4): el contorno late varias
   * veces (nada si se pide reducir el movimiento).
   */
  private resaltarSeleccion(): void {
    if (this.sinMovimiento) return;
    this.latidos = LATIDOS_RESALTADO;
    this.inicioPulso = performance.now();
    this.pedirDibujo();
  }

  /**
   * Pulso de la selección: un destello dorado que se abre y se desvanece en medio segundo
   * (sin él si el dispositivo pide reducir el movimiento).
   */
  private pulso(camino: Path2D, figura: Figura, camara: Camara): void {
    const latido = this.latidoActual();
    if (!latido) return;
    const { progreso, fuerza } = latido;
    const resto = (1 - progreso) * fuerza;
    const { ctx } = this;
    ctx.fillStyle = `rgba(255, 214, 120, ${0.22 * resto})`;
    ctx.fill(camino);
    ctx.strokeStyle = `rgba(255, 214, 120, ${0.6 * resto})`;
    ctx.lineWidth = (2.2 + 9 * progreso) / camara.k;
    ctx.stroke(camino);
    // En los países diminutos, un anillo que crece alrededor de su punto.
    const [x0, y0, x1, y1] = figura.caja;
    if (figura.etiqueta && Math.max(x1 - x0, y1 - y0) * camara.k < UMBRAL_PEQUENO_PX) {
      ctx.beginPath();
      ctx.arc(
        figura.etiqueta[0],
        figura.etiqueta[1],
        (7 + 14 * progreso) / camara.k,
        0,
        Math.PI * 2,
      );
      ctx.lineWidth = 2 / camara.k;
      ctx.stroke();
    }
    this.pedirDibujoSiguiente = true;
  }

  /** Las regiones del mundo, para dibujarlas en otra parte (tarea f33-t2): se descargan si faltan. */
  pedirRegiones(): Promise<CapaRegionesPreparada> {
    if (this.regiones) return Promise.resolve(this.regiones);
    return new Promise((listo, fallo) => {
      this.esperanRegiones.push({ listo, fallo });
      this.descargarRegiones();
    });
  }

  /** Descarga las regiones la primera vez que el zoom pasa de ZOOM_CARGA_REGIONES. */
  private capaRegiones(): CapaRegionesPreparada | null {
    if (this.regiones || !this.urls.regiones) return this.regiones;
    const hacenFalta =
      zoomRelativo(this.camara) >= ZOOM_CARGA_REGIONES || this.regionPendiente !== null;
    if (hacenFalta) this.descargarRegiones();
    return null;
  }

  private descargarRegiones(): void {
    if (!this.cargandoRegiones) {
      this.cargandoRegiones = true;
      fetch(this.urls.regiones ?? '')
        .then((r) =>
          r.ok ? (r.json() as Promise<TopologiaRegiones>) : Promise.reject(new Error()),
        )
        .then((topo) => {
          this.regiones = prepararRegiones(topo);
          this.inicioRegiones = performance.now();
          this.pedirDibujo();
          for (const { listo } of this.esperanRegiones.splice(0)) listo(this.regiones);
          const pendiente = this.regionPendiente;
          const alLlegar = this.alLlegarPendiente;
          this.regionPendiente = null;
          this.alLlegarPendiente = null;
          if (pendiente) {
            this.seleccionarRegion(pendiente);
            alLlegar?.();
          }
        })
        .catch((error: unknown) => {
          // Sin conexión, el mapa sigue sin regiones; se reintenta en el próximo zoom.
          this.cargandoRegiones = false;
          for (const { fallo } of this.esperanRegiones.splice(0)) fallo(error);
        });
    }
  }

  private caminoRegion(region: RegionMapa): Path2D {
    let camino = this.caminosRegion.get(region.id);
    if (!camino) {
      camino = new Path2D(region.camino);
      this.caminosRegion.set(region.id, camino);
    }
    return camino;
  }

  /**
   * Opacidad de las regiones de cada país visible (transición de la tarea f5-t4): aparecen poco
   * a poco según crece el país en pantalla y, la primera vez, con un fundido de 0,4 s.
   */
  private calcularPaisesConRegiones(paises: Figura[], camara: Camara): void {
    const capa = this.capaRegiones();
    if (!capa) return;
    const fundido = this.sinMovimiento
      ? 1
      : Math.min(1, (performance.now() - this.inicioRegiones) / DURACION_FUNDIDO_REGIONES_MS);
    if (fundido < 1) this.pedirDibujoSiguiente = true;
    for (const figura of paises) {
      const tamano = Math.sqrt(figura.area) * camara.k;
      if (!regionesVisibles(tamano)) continue;
      if ((capa.porPais.get(figura.id)?.length ?? 0) < 2) continue;
      this.paisesConRegiones.set(figura.id, opacidadRegiones(tamano) * fundido);
    }
  }

  /**
   * En las capas por región (riqueza y población), cada región de los países que se ven con
   * regiones toma el color de su propio dato, con el mismo fundido con que aparecen sus
   * fronteras. Las regiones sin dato dejan ver el color de su país.
   */
  private pintarRegionesCapa(nivel: Nivel, paises: Figura[], capa: Coloreado): void {
    const regiones = this.regiones;
    const colorRegion = capa.region;
    if (!regiones || !colorRegion) return;
    const { ctx } = this;
    for (const figura of paises) {
      const opacidad = this.paisesConRegiones.get(figura.id);
      if (!opacidad) continue;
      ctx.save();
      ctx.clip(this.camino(nivel, figura));
      for (const region of regiones.porPais.get(figura.id) ?? []) {
        let color = this.coloresRegion.get(region.id);
        if (color === undefined) {
          color = colorRegion(region.id, region.forma);
          this.coloresRegion.set(region.id, color);
        }
        if (!color) continue;
        ctx.globalAlpha = opacidad * this.opacidadPaises() * this.avanceRegiones;
        ctx.fillStyle = color;
        ctx.fill(this.caminoRegion(region));
      }
      ctx.restore();
    }
  }

  /** Cada región con un tono algo más claro u oscuro que su país (distinto de sus vecinas). */
  private tintarRegiones(nivel: Nivel, paises: Figura[]): void {
    const capa = this.regiones;
    if (!capa) return;
    const { ctx } = this;
    for (const figura of paises) {
      const opacidad = this.paisesConRegiones.get(figura.id);
      if (!opacidad) continue;
      ctx.save();
      ctx.clip(this.camino(nivel, figura));
      for (const region of capa.porPais.get(figura.id) ?? []) {
        const [color, alfa] = VELOS_TONO[capa.tono.get(region.id) ?? 2]!;
        if (alfa === 0) continue;
        ctx.fillStyle = `rgba(${color}, ${alfa * opacidad})`;
        ctx.fill(this.caminoRegion(region));
      }
      ctx.restore();
    }
  }

  /**
   * Fronteras interiores de los países grandes en pantalla (líneas discontinuas y claras),
   * recortadas al contorno del país para que no se salgan por la costa.
   */
  private dibujarRegiones(nivel: Nivel, paises: Figura[], camara: Camara): void {
    const capa = this.regiones;
    if (!capa) return;
    const { ctx } = this;
    for (const figura of paises) {
      const opacidad = this.paisesConRegiones.get(figura.id);
      if (!opacidad) continue;
      let fronteras = this.fronterasRegion.get(figura.id);
      if (!fronteras) {
        fronteras = new Path2D(capa.fronteras(figura.id));
        this.fronterasRegion.set(figura.id, fronteras);
      }
      ctx.save();
      ctx.clip(this.camino(nivel, figura));
      ctx.strokeStyle = `rgba(240, 244, 252, ${0.42 * opacidad})`;
      ctx.lineWidth = 0.9 / camara.k;
      ctx.setLineDash([4 / camara.k, 3 / camara.k]);
      ctx.stroke(fronteras);
      ctx.restore();
    }
  }

  /** Resaltado de la región señalada (blanco) y de la seleccionada (dorado, con su pulso). */
  private resaltarRegiones(nivel: Nivel, paises: Figura[], camara: Camara): void {
    const { ctx } = this;
    const dibujar = (region: RegionMapa | null, seleccionada: boolean): void => {
      if (!region) return;
      const pais = paises.find((f) => f.id === region.pais);
      if (!pais) return;
      const camino = this.caminoRegion(region);
      ctx.save();
      ctx.clip(this.camino(nivel, pais));
      ctx.fillStyle = seleccionada ? 'rgba(255, 214, 120, 0.18)' : 'rgba(255, 255, 255, 0.12)';
      ctx.fill(camino);
      ctx.strokeStyle = seleccionada ? '#ffd678' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = (seleccionada ? 2.2 : 1.5) / camara.k;
      ctx.stroke(camino);
      const latido = seleccionada ? this.latidoActual() : null;
      if (latido) {
        const resto = (1 - latido.progreso) * latido.fuerza;
        ctx.fillStyle = `rgba(255, 214, 120, ${0.22 * resto})`;
        ctx.fill(camino);
        ctx.strokeStyle = `rgba(255, 214, 120, ${0.6 * resto})`;
        ctx.lineWidth = (2.2 + 9 * latido.progreso) / camara.k;
        ctx.stroke(camino);
        this.pedirDibujoSiguiente = true;
      }
      ctx.restore();
    };
    if (this.regionSenalada !== this.regionSeleccionada) dibujar(this.regionSenalada, false);
    dibujar(this.regionSeleccionada, true);
  }

  /**
   * Luz y sombra en los bordes de los países (tarea f6-t4): el contorno, desplazado hacia el
   * sureste y recortado a la tierra, deja una línea clara junto a los bordes del noroeste; y
   * desplazado hacia el noroeste, una oscura junto a los del sureste. Parecen relieves en
   * bajorrelieve, sin 3D.
   */
  private biselar(nivel: Nivel, paises: Figura[], camara: Camara): void {
    if (paises.length === 0) return;
    const { ctx } = this;
    const tierra = new Path2D();
    for (const figura of paises) tierra.addPath(this.camino(nivel, figura));
    const d = BISEL_PX / camara.k;
    ctx.save();
    ctx.clip(tierra);
    ctx.lineWidth = GROSOR_BISEL_PX / camara.k;
    ctx.lineJoin = 'round';
    ctx.translate(d, d);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.stroke(tierra);
    ctx.translate(-2 * d, -2 * d);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.stroke(tierra);
    ctx.restore();
  }

  /**
   * El país seleccionado «se levanta» (tarea f6-t4): proyecta una sombra difuminada hacia el
   * sureste sobre lo que lo rodea, que aparece en un instante al seleccionarlo.
   */
  private elevar(camino: Path2D, visible: readonly number[]): void {
    const { ctx, dpr } = this;
    const t = this.sinMovimiento
      ? 1
      : Math.min(1, (performance.now() - this.inicioElevacion) / DURACION_ELEVACION_MS);
    if (t < 1) this.pedirDibujoSiguiente = true;
    const subida = 1 - (1 - t) ** 3;
    const fuera = new Path2D();
    fuera.rect(visible[0]!, visible[1]!, visible[2]! - visible[0]!, visible[3]! - visible[1]!);
    fuera.addPath(camino);
    ctx.save();
    // Solo fuera del país: la sombra cae sobre sus vecinos y sobre el mar.
    ctx.clip(fuera, 'evenodd');
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 16 * dpr * subida;
    ctx.shadowOffsetX = 6 * dpr * subida;
    ctx.shadowOffsetY = 8 * dpr * subida;
    ctx.fillStyle = '#000';
    ctx.fill(camino);
    ctx.restore();
  }

  private resaltar(
    nivel: Nivel,
    paises: Figura[],
    camara: Camara,
    visible: readonly number[],
  ): void {
    const { ctx } = this;
    this.resaltarRegiones(nivel, paises, camara);
    // El país del jugador (tarea f10-t3): contorno doble, azul claro sobre una línea oscura,
    // que se ve sobre cualquier color; si está seleccionado, manda el dorado de la selección.
    const propio = paises.find((f) => f.id === this.jugador && f.id !== this.seleccionado);
    if (propio) {
      const camino = this.camino(nivel, propio);
      ctx.fillStyle = 'rgba(143, 211, 255, 0.1)';
      ctx.fill(camino);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(6, 14, 28, 0.55)';
      ctx.lineWidth = 4 / camara.k;
      ctx.stroke(camino);
      ctx.strokeStyle = COLOR_JUGADOR;
      ctx.lineWidth = 2 / camara.k;
      ctx.stroke(camino);
      this.anillo(propio, camara, COLOR_JUGADOR);
    }
    const senalada = paises.find((f) => f.id === this.senalado && f.id !== this.seleccionado);
    if (senalada) {
      const camino = this.camino(nivel, senalada);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill(camino);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.4 / camara.k;
      ctx.stroke(camino);
      this.anillo(senalada, camara, 'rgba(255, 255, 255, 0.85)');
    }
    const elegida = paises.find((f) => f.id === this.seleccionado);
    if (elegida) {
      const camino = this.camino(nivel, elegida);
      this.elevar(camino, visible);
      ctx.fillStyle = 'rgba(255, 214, 120, 0.16)';
      ctx.fill(camino);
      ctx.strokeStyle = '#ffd678';
      ctx.lineWidth = 2.2 / camara.k;
      ctx.stroke(camino);
      this.anillo(elegida, camara, '#ffd678');
      this.pulso(camino, elegida, camara);
    }
  }

  /** Sombra de la noche sobre esta copia del mundo, desplazada con la longitud del Sol. */
  private dibujarNoche(): void {
    const noche = this.noche;
    if (!noche) return;
    const { ctx } = this;
    const desplazamiento = (noche.longitud / 360) * ANCHO_MUNDO;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, ANCHO_MUNDO, ALTO_MUNDO);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    for (const x of [desplazamiento - ANCHO_MUNDO, desplazamiento, desplazamiento + ANCHO_MUNDO]) {
      if (x + ANCHO_MUNDO <= 0 || x >= ANCHO_MUNDO) continue;
      ctx.drawImage(noche.imagen, x, 0, ANCHO_MUNDO, ALTO_MUNDO);
    }
    ctx.restore();
  }

  private caminoAgua(elemento: ElementoAgua): Path2D {
    let camino = this.caminosAgua.get(elemento);
    if (!camino) {
      camino = new Path2D(elemento.camino);
      this.caminosAgua.set(elemento, camino);
    }
    return camino;
  }

  destruir(): void {
    this.detenerAnimacion();
    document.fonts?.removeEventListener?.('loadingdone', this.alCargarLetra);
    this.observador.disconnect();
    this.lienzo.remove();
  }

  get vista(): Camara {
    return this.camara;
  }

  set vista(camara: Camara) {
    this.camara = limitar(camara);
    this.pedirDibujo();
  }

  /** Dibuja en el siguiente fotograma (varias peticiones seguidas se juntan en una). */
  pedirDibujo(): void {
    if (this.dibujoPendiente) return;
    this.dibujoPendiente = true;
    requestAnimationFrame(() => {
      this.dibujoPendiente = false;
      this.dibujar();
    });
  }

  private async descargar(url: string): Promise<TopologiaMapa> {
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status} en ${url}`);
    return (await respuesta.json()) as TopologiaMapa;
  }

  private ajustarTamano(): void {
    const ancho = this.contenedor.clientWidth || 1;
    const alto = this.contenedor.clientHeight || 1;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.lienzo.width = Math.round(ancho * this.dpr);
    this.lienzo.height = Math.round(alto * this.dpr);
    this.lienzo.style.width = `${ancho}px`;
    this.lienzo.style.height = `${alto}px`;
    this.camara = limitar({ ...this.camara, ancho, alto });
    this.pedirDibujo();
  }

  private nivelParaZoom(): Nivel | null {
    if (zoomRelativo(this.camara) >= ZOOM_DETALLE) {
      if (this.detalle) return this.detalle;
      if (!this.cargandoDetalle) {
        this.cargandoDetalle = true;
        this.descargar(this.urls.detalle)
          .then((topo) => {
            this.detalle = crearNivel(topo);
            this.pedirDibujo();
          })
          .catch(() => {
            // Sin conexión se sigue usando el nivel «mundo»; se reintenta en el próximo zoom.
            this.cargandoDetalle = false;
          });
      }
    }
    return this.mundo;
  }

  private camino(nivel: Nivel, figura: Figura): Path2D {
    let camino = nivel.caminos.get(figura);
    if (!camino) {
      camino = new Path2D(figura.camino);
      nivel.caminos.set(figura, camino);
    }
    return camino;
  }

  /** Ancho de un texto con una fuente (con memoria, porque se mide en cada fotograma). */
  private medirTexto(texto: string, fuente: string): number {
    const clave = `${fuente}|${texto}`;
    let anchoTexto = this.anchosTexto.get(clave);
    if (anchoTexto === undefined) {
      this.ctx.font = fuente;
      anchoTexto = this.ctx.measureText(texto).width;
      this.anchosTexto.set(clave, anchoTexto);
    }
    return anchoTexto;
  }

  /**
   * Nombres de países (tarea f4-t2) y capitales y ciudades (tarea f4-t3), sin pisarse.
   * Orden de preferencia (ajuste f4-a2): nombres de países, que esquivan los puntos de las
   * capitales; después, los nombres de las capitales (si no caben, queda solo su punto) y, por
   * último, las demás ciudades.
   */
  private dibujarRotulos(camara: Camara): void {
    if (!this.mundo) return;
    const { ctx } = this;
    const z = zoomWeb(camara.k);
    const aPantalla = (x: number, y: number, desplazamiento: number): [number, number] => [
      (x + desplazamiento - camara.cx) * camara.k + camara.ancho / 2,
      (y - camara.cy) * camara.k + camara.alto / 2,
    ];
    const capitales: CandidatoCiudad[] = [];
    const otras: CandidatoCiudad[] = [];
    const candidatos: CandidatoRotulo[] = [];
    for (const desplazamiento of copiasVisibles(camara)) {
      for (const { ciudad, x, y } of this.ciudades) {
        if (!ciudadVisible(ciudad, z)) continue;
        const [px, py] = aPantalla(x, y, desplazamiento);
        // Las que caen fuera de la pantalla no hace falta ni ordenarlas.
        if (px < -20 || px > camara.ancho + 20 || py < -20 || py > camara.alto + 20) continue;
        (ciudad.capital ? capitales : otras).push({ ciudad, x: px, y: py });
      }
      for (const figura of this.mundo.figuras.paises) {
        const texto = this.nombresPaises.get(figura.id);
        if (!texto || !figura.etiqueta) continue;
        const [px, py] = aPantalla(figura.etiqueta[0], figura.etiqueta[1], desplazamiento);
        const textoCorto = this.nombresCortos.get(figura.id);
        candidatos.push({
          id: figura.id,
          texto,
          ...(textoCorto ? { textoCorto } : {}),
          x: px,
          y: py,
          tamanoPais: Math.sqrt(figura.area) * camara.k,
        });
      }
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.letterSpacing = '0px';
    const medirCiudad = (texto: string, capital: boolean): number =>
      this.medirTexto(texto, fuenteCiudad(capital));
    const alturaCiudad = (capital: boolean): number => (capital ? LETRA_CAPITAL : LETRA_CIUDAD);
    const { ancho, alto } = camara;
    // Los puntos de las capitales se reservan antes, para que ningún nombre de país los tape.
    const puntosCapitales: Caja[] = capitales.map(({ x, y }) => [x - 5, y - 5, x + 5, y + 5]);

    ctx.letterSpacing = '0.05em';
    const fuentePais = (tamano: number): string => `600 ${tamano}px ${FUENTE_ROTULOS}`;
    const rotulos = colocarRotulos(
      candidatos,
      (texto, tamano) => this.medirTexto(texto, fuentePais(tamano)),
      ancho,
      alto,
      puntosCapitales,
    );
    ctx.letterSpacing = '0px';
    const ocupadas: Caja[] = rotulos.map((r) => r.caja);
    const colocadasCapitales = colocarCiudades(
      capitales,
      medirCiudad,
      alturaCiudad,
      ancho,
      alto,
      ocupadas,
      true,
    );
    ocupadas.push(
      ...colocadasCapitales.flatMap((c) => [c.cajaPunto, ...(c.cajaTexto ? [c.cajaTexto] : [])]),
    );
    // Nombres de las regiones de los países que las muestran (Fase 5), antes que las ciudades.
    const candidatosRegiones: CandidatoNombreRegion[] = [];
    if (this.regiones) {
      for (const desplazamiento of copiasVisibles(camara)) {
        for (const [pais, opacidad] of this.paisesConRegiones) {
          // Los nombres salen cuando las regiones ya se ven bien.
          if (opacidad < 0.35) continue;
          for (const region of this.regiones.porPais.get(pais) ?? []) {
            const [px, py] = aPantalla(region.etiqueta[0], region.etiqueta[1], desplazamiento);
            if (px < -50 || px > ancho + 50 || py < -20 || py > alto + 20) continue;
            candidatosRegiones.push({
              id: region.id,
              texto: region.nombre,
              x: px,
              y: py,
              tamano: Math.sqrt(region.area) * camara.k,
            });
          }
        }
      }
    }
    const nombresRegiones = colocarNombresRegiones(
      candidatosRegiones,
      (texto) => this.medirTexto(texto, FUENTE_REGION),
      LETRA_REGION,
      ancho,
      alto,
      ocupadas,
    );
    ocupadas.push(...nombresRegiones.map((n) => n.caja));
    const colocadasOtras = colocarCiudades(otras, medirCiudad, alturaCiudad, ancho, alto, ocupadas);

    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(6, 12, 24, 0.7)';
    ctx.letterSpacing = '0.05em';
    ctx.textAlign = 'center';
    for (const rotulo of rotulos) {
      ctx.font = fuentePais(rotulo.tamano);
      ctx.lineWidth = Math.max(2.5, rotulo.tamano / 5);
      ctx.fillStyle = rotulo.id === this.seleccionado ? '#ffe3a1' : 'rgba(255, 255, 255, 0.92)';
      const salto = rotulo.tamano * 1.15;
      const y0 = rotulo.y - ((rotulo.lineas.length - 1) * salto) / 2;
      rotulo.lineas.forEach((linea, i) => {
        ctx.strokeText(linea, rotulo.x, y0 + i * salto);
        ctx.fillText(linea, rotulo.x, y0 + i * salto);
      });
    }
    ctx.letterSpacing = '0px';
    ctx.font = FUENTE_REGION;
    ctx.lineWidth = 2.5;
    for (const nombre of nombresRegiones) {
      ctx.fillStyle =
        nombre.id === this.regionSeleccionada?.id ? '#ffe3a1' : 'rgba(236, 240, 248, 0.82)';
      ctx.strokeText(nombre.texto, nombre.x, nombre.y);
      ctx.fillText(nombre.texto, nombre.x, nombre.y);
    }
    this.ciudadesDibujadas = [...colocadasCapitales, ...colocadasOtras];
    for (const colocada of [...colocadasOtras, ...colocadasCapitales]) this.dibujarCiudad(colocada);
    this.resaltarCiudades(camara, aPantalla);
  }

  /**
   * Anillo blanco en la ciudad señalada y dorado en la seleccionada (con su pulso). La
   * seleccionada se marca aunque a este zoom no tocara dibujarla (ajuste f4-a4).
   */
  private resaltarCiudades(
    camara: Camara,
    aPantalla: (x: number, y: number, desplazamiento: number) => [number, number],
  ): void {
    const { ctx } = this;
    const anillo = (x: number, y: number, radio: number, color: string, grosor: number): void => {
      ctx.beginPath();
      ctx.arc(x, y, radio, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = grosor;
      ctx.stroke();
    };
    const senalada = this.ciudadesDibujadas.find(
      (c) => c.ciudad === this.ciudadSenalada && c.ciudad !== this.ciudadSeleccionada,
    );
    if (senalada) anillo(senalada.x, senalada.y, 7.5, 'rgba(255, 255, 255, 0.9)', 1.8);

    const elegida = this.ciudadSeleccionada;
    const datos = elegida ? this.ciudades.find((c) => c.ciudad === elegida) : undefined;
    if (!elegida || !datos) return;
    for (const desplazamiento of copiasVisibles(camara)) {
      const [x, y] = aPantalla(datos.x, datos.y, desplazamiento);
      if (x < -30 || x > camara.ancho + 30 || y < -30 || y > camara.alto + 30) continue;
      if (!this.ciudadesDibujadas.some((c) => c.ciudad === elegida)) {
        this.dibujarCiudad({
          ciudad: elegida,
          x,
          y,
          lado: null,
          cajaPunto: [x, y, x, y],
          cajaTexto: null,
        });
      }
      anillo(x, y, 8, '#ffd678', 2.4);
      const latido = this.latidoActual();
      if (latido) {
        const resto = (1 - latido.progreso) * latido.fuerza;
        anillo(x, y, 8 + 18 * latido.progreso, `rgba(255, 214, 120, ${0.7 * resto})`, 2);
        this.pedirDibujoSiguiente = true;
      }
    }
  }

  /** Punto y nombre de una ciudad: las capitales con un círculo con punto central. */
  private dibujarCiudad({ ciudad, x, y, lado }: CiudadColocada): void {
    const { ctx } = this;
    ctx.beginPath();
    if (ciudad.capital) {
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#f4f1e8';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(6, 12, 24, 0.85)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = '#1b2436';
      ctx.fill();
    } else {
      // Las capitales de provincia, con un punto algo mayor.
      ctx.arc(x, y, ciudad.capitalRegional ? 3.1 : 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#e9edf5';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(6, 12, 24, 0.85)';
      ctx.stroke();
    }
    if (lado === null) return;
    ctx.font = fuenteCiudad(ciudad.capital);
    ctx.textAlign = lado === 'derecha' ? 'left' : 'right';
    const tx = lado === 'derecha' ? x + SEPARACION_NOMBRE : x - SEPARACION_NOMBRE;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(6, 12, 24, 0.75)';
    ctx.strokeText(ciudad.nombre, tx, y);
    ctx.fillStyle =
      ciudad === this.ciudadSeleccionada
        ? '#ffe3a1'
        : ciudad.capital
          ? '#ffffff'
          : 'rgba(232, 237, 247, 0.9)';
    ctx.fillText(ciudad.nombre, tx, y);
  }

  private dibujar(): void {
    const inicio = performance.now();
    const { ctx, camara, dpr, estilo } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // El océano se pinta de una vez en todo el lienzo: pintarlo por copias del mundo dejaba
    // una línea fina donde se juntan al cruzar el Pacífico.
    ctx.fillStyle = this.mundo ? estilo.oceano : estilo.fondo;
    ctx.fillRect(0, 0, this.lienzo.width, this.lienzo.height);

    const nivel = this.nivelParaZoom();
    if (nivel) {
      this.nivelActual = nivel === this.detalle ? 'detalle' : 'mundo';
      this.paisesConRegiones = new Map();
      const [vx0, vy0, vx1, vy1] = rectanguloVisible(camara);
      for (const desplazamiento of copiasVisibles(camara)) {
        // Cada copia del mundo se dibuja con su propio desplazamiento horizontal.
        ctx.setTransform(
          dpr * camara.k,
          0,
          0,
          dpr * camara.k,
          dpr * ((desplazamiento - camara.cx) * camara.k + camara.ancho / 2),
          dpr * ((0 - camara.cy) * camara.k + camara.alto / 2),
        );
        const visible = [vx0 - desplazamiento, vy0, vx1 - desplazamiento, vy1];

        const zonas = nivel.figuras.zonas.filter((f) => cajasSeCruzan(f.caja, visible));
        const paises = nivel.figuras.paises.filter((f) => cajasSeCruzan(f.caja, visible));
        if (this.terreno) {
          // Terreno debajo de todo: los países lo dejan ver según la intensidad elegida.
          ctx.imageSmoothingQuality = 'high';
          this.terreno.dibujar(ctx, visible, ANCHO_MUNDO * camara.k * dpr, 0.6 / camara.k);
        }
        const avance = this.avanceCambioCapa();
        const cambio = this.cambioCapa;
        const opacidad = cambio
          ? cambio.opacidad + (this.opacidadPaises() - cambio.opacidad) * avance
          : this.opacidadPaises();
        ctx.globalAlpha = opacidad;
        ctx.fillStyle = estilo.zona;
        for (const figura of zonas) ctx.fill(this.camino(nivel, figura));
        const capa = this.coloreado;
        this.calcularPaisesConRegiones(paises, camara);
        const conRegiones = capa?.region && this.regiones ? this.paisesConRegiones : null;
        for (const figura of paises) {
          // Bajo las regiones de una capa por región, el país se pinta más transparente: con
          // las regiones encima (opacidad × o), el terreno se ve igual que fuera de ellas.
          const o = conRegiones?.get(figura.id) ?? 0;
          ctx.globalAlpha =
            o > 0 && opacidad < 1 ? 1 - (1 - opacidad) / (1 - opacidad * o) : opacidad;
          const color = this.colorPais(figura.id);
          const antes = cambio?.desde.get(figura.id);
          ctx.fillStyle = antes ? mezclarHex(antes, color, avance) : color;
          ctx.fill(this.camino(nivel, figura));
        }
        ctx.globalAlpha = 1;
        // En las capas de datos, los tonos de las regiones sugerirían diferencias que no hay;
        // las capas por región dan a cada región el color de su propio dato.
        if (!capa) this.tintarRegiones(nivel, paises);
        else {
          // Las regiones de la capa nueva aparecen con el cambio de capa.
          this.avanceRegiones = avance;
          this.pintarRegionesCapa(nivel, paises, capa);
        }
        // Lagos antes del relieve, para que también tengan su sombreado.
        const z = zoomWeb(camara.k);
        const lagos = (this.agua?.lagos ?? []).filter(
          (lago) => lago.z <= z + 0.6 && cajasSeCruzan(lago.caja, visible),
        );
        ctx.fillStyle = estilo.agua;
        for (const lago of lagos) ctx.fill(this.caminoAgua(lago));
        if (this.relieve) {
          // «Luz suave»: el gris medio no cambia nada; más claro ilumina y más oscuro sombrea.
          ctx.globalCompositeOperation = 'soft-light';
          ctx.imageSmoothingQuality = 'high';
          this.relieve.dibujar(ctx, visible, ANCHO_MUNDO * camara.k * dpr, 0.6 / camara.k);
          ctx.globalCompositeOperation = 'source-over';
        }
        this.biselar(nivel, paises, camara);
        // Ríos: más gruesos los grandes y al acercarse.
        ctx.strokeStyle = estilo.agua;
        ctx.lineCap = 'round';
        for (const rio of this.agua?.rios ?? []) {
          if (rio.z > z + 0.6 || !cajasSeCruzan(rio.caja, visible)) continue;
          const grosor = Math.min(2.2, 0.5 + 0.25 * (z - rio.z) + (rio.z <= 2.1 ? 0.4 : 0));
          ctx.lineWidth = Math.max(0.5, grosor) / camara.k;
          ctx.stroke(this.caminoAgua(rio));
        }
        ctx.strokeStyle = estilo.borde;
        ctx.lineWidth = Math.min(1.4, 0.6 + 0.12 * (z - 2.5)) / camara.k;
        ctx.lineJoin = 'round';
        for (const figura of [...zonas, ...paises]) ctx.stroke(this.camino(nivel, figura));
        this.dibujarRegiones(nivel, paises, camara);
        // La noche, debajo de lo resaltado y de los nombres, que se siguen leyendo.
        this.dibujarNoche();
        this.resaltar(nivel, paises, camara, visible);
      }
      this.dibujarRotulos(camara);
    }

    if (this.pedirDibujoSiguiente) {
      // Hay una animación en marcha: otro fotograma.
      this.pedirDibujoSiguiente = false;
      this.pedirDibujo();
    }

    const fin = performance.now();
    this.msUltimo = fin - inicio;
    this.marcas.push(fin);
    while (this.marcas.length > 0 && this.marcas[0]! < fin - 1000) this.marcas.shift();
    this.alDibujar?.({ fps: this.marcas.length, msUltimo: this.msUltimo, nivel: this.nivelActual });

    // Si el mapa se ha movido bajo un ratón quieto (teclado, zoom animado), el país señalado cambia.
    const raton = this.raton;
    if (raton && this.camaraSenalada !== this.camara) {
      queueMicrotask(() => this.alPasar(raton[0], raton[1]));
    }
  }
}
