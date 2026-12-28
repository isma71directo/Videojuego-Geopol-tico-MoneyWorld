/**
 * El despacho central (tarea f22-t1, decisión del jugador): todo el gobierno en una sola ventana
 * grande, con el mapa detrás.
 *
 * - **Carril:** a la izquierda de la pantalla, siempre a la vista, los 8 apartados. Un clic (o su
 *   letra: G, I, P, E, U, J, V y N) abre el despacho en ese apartado; otro lo cierra.
 * - **Lista:** los ministerios y secciones del apartado. Algunas se despliegan: las organizaciones
 *   del país, los países, las regiones… (`desplegables.ts`); las pestañas son las de lo escogido.
 * - **Centro:** lo elegido, con sus pestañas. Se abre por la primera que ya tiene contenido y
 *   recuerda la última que se miró.
 * - **Lateral:** los indicadores del país y las acciones (los da la pantalla del mapa).
 *
 * Teclado: en el carril y en la lista, flechas, Inicio, Fin e Intro; Escape cierra el despacho.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import { alReves, animar, DURACIONES, retirar } from './componentes/animacion';
import {
  alCambiarLineas,
  desplegableDe,
  lineasDe,
  seVe,
  type Desplegable,
  type GrupoLineas,
  type Linea,
} from './desplegables';
import { indiceConTecla } from './componentes/geometria';
import { ocultarInformacion } from './componentes/info';
import { crearPestanas } from './componentes/pestanas';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import {
  APARTADOS,
  contenidoDe,
  contenidoReal,
  etiquetaConAtajo,
  iconoElemento,
  nombreElemento,
  pestanaLlena,
  pestanasDe,
  tituloElemento,
  tituloPestana,
} from './secciones';
import './estilos/despacho.css';

export interface Despacho {
  readonly elemento: HTMLElement;
  /** La zona de lo elegido (para cambiarla sin cerrar el despacho). */
  readonly cuerpo: HTMLElement;
  /** El ministerio o la sección a la vista. */
  readonly actual: string;
  /** Cierra el despacho; con `alInstante`, sin animación ni sonido (al salir de la partida). */
  cerrar(alInstante?: boolean): void;
}

/** Lo que da la pantalla del mapa: la columna de la derecha y qué hacer al abrir y cerrar. */
export interface EntornoDespacho {
  /** Los paneles del lateral para lo que está a la vista. */
  lateral?: (elemento: string) => Hijo[];
  /** La nota de un elemento de la lista (la calidad de su servicio), si la tiene. */
  nota?: (elemento: string) => HTMLElement | null;
  /** Se abre o se cierra: el ancho que tapa del mapa, en píxeles (0 al cerrarse). */
  alCambiar?: (tapado: number) => void;
}

const FOTOGRAMAS_DESPACHO: readonly Keyframe[] = [
  { opacity: 0, translate: '-24px 0' },
  { opacity: 1, translate: '0 0' },
];

let entorno: EntornoDespacho = {};
let abierto: (Despacho & { ir(elemento: string): void; pintarLateral(): void }) | null = null;
/** Lo último que se miró en cada apartado y la última pestaña de cada elemento. */
const ultimoDe = new Map<string, string>();
const pestanaDe = new Map<string, string>();
/** Los grupos de los desplegables que el jugador ha abierto o recogido. */
const abiertos = new Map<string, boolean>();
const oyentes = new Set<() => void>();
const avisar = (): void => oyentes.forEach((f) => f());

/** Da (o quita, con {}) lo que pone la pantalla del mapa; olvida lo que se miraba. */
export function prepararDespacho(nuevo: EntornoDespacho): void {
  entorno = nuevo;
  ultimoDe.clear();
  pestanaDe.clear();
  abiertos.clear();
}

export const apartadoDe = (elemento: string): string | null =>
  APARTADOS.find((a) => a.elementos.includes(elemento))?.id ?? null;

/** El despacho, si está abierto. */
export const despachoAbierto = (): Despacho | null =>
  abierto?.elemento.isConnected ? abierto : null;

export function cerrarDespacho(alInstante = false): void {
  abierto?.cerrar(alInstante);
}

/** Vuelve a pintar, si está a la vista, un elemento con contenido de verdad. */
export function refrescarElemento(elemento: string): void {
  if (despachoAbierto()?.actual !== elemento) return;
  const contenido = contenidoReal(elemento);
  if (contenido) abierto!.cuerpo.replaceChildren(contenido);
}

/** Pone al día el lateral (cada mes de la partida). */
export function refrescarLateral(): void {
  if (despachoAbierto()) abierto!.pintarLateral();
}

/** Abre un ministerio o una sección en el despacho (y el despacho, si está cerrado). */
export function abrirElemento(elemento: string, pestana?: string): Despacho | null {
  if (!apartadoDe(elemento) || pestanasDe(elemento).length === 0) return null;
  if (pestana) {
    pestanaDe.set(elemento, pestana);
    desplegableDe(elemento)?.aPestana?.(pestana);
  }
  if (!despachoAbierto()) abierto = crearDespacho();
  else if (abierto!.actual === elemento && !pestana) return abierto;
  abierto!.ir(elemento);
  return abierto;
}

/** Lo que va en el centro: el contenido de verdad, sus pestañas o su única pestaña. */
function centro(elemento: string): HTMLElement {
  const real = contenidoReal(elemento);
  if (real) return real;
  const pestanas = pestanasDe(elemento).filter(({ id }) => seVe(elemento, id));
  const [unica] = pestanas;
  if (pestanas.length === 1 && unica) return contenidoDe(elemento, unica);
  const llenas = pestanas.filter((p) => pestanaLlena(elemento, p.id));
  const grupo = crearPestanas(
    pestanas.map((pestana) => ({
      id: pestana.id,
      titulo: tituloPestana(elemento, pestana.id),
      contenido: () => [contenidoDe(elemento, pestana)],
    })),
    {
      etiqueta: tituloElemento(elemento),
      inicial: (pestanas.find(({ id }) => id === pestanaDe.get(elemento)) ?? llenas[0])?.id,
      alCambiar: (id) => pestanaDe.set(elemento, id),
    },
  );
  // Las que aún no tienen contenido se ven más apagadas.
  grupo.elemento.querySelectorAll('[role="tab"]').forEach((boton, i) => {
    boton.classList.toggle(
      'pestanas__pestana--vacia',
      llenas.length > 0 && !llenas.includes(pestanas[i]!),
    );
  });
  return grupo.elemento;
}

/** Flechas, Inicio y Fin en una lista de botones en columna. */
function recorrer(evento: KeyboardEvent, botones: readonly HTMLButtonElement[]): void {
  const actual = botones.indexOf(evento.target as HTMLButtonElement);
  if (actual < 0) return;
  const tecla =
    evento.key === 'ArrowUp' ? 'ArrowLeft' : evento.key === 'ArrowDown' ? 'ArrowRight' : evento.key;
  const destino = indiceConTecla(actual, tecla, botones.length);
  if (destino === null) return;
  evento.preventDefault();
  botones.forEach((boton, i) => (boton.tabIndex = i === destino ? 0 : -1));
  botones[destino]!.focus();
}

/** La cabecera: la sección y lo escogido en su desplegable. */
function ponerTitulo(titulo: HTMLElement, elemento: string, d: Desplegable | undefined): void {
  const linea = d && lineasDe(d).find(({ id }) => id === d.elegida());
  titulo.replaceChildren(
    tituloElemento(elemento),
    ...(linea
      ? [el('span', { class: 'despacho__escogido' }, ` › ${linea.titulo ?? linea.nombre}`)]
      : []),
  );
}
/** Las líneas de un desplegable, debajo de su sección. */
function crearLineas(
  elemento: string,
  desplegable: Desplegable,
  { escoger, repintar }: { escoger: (id: string) => void; repintar: () => void },
): HTMLElement {
  const elegida = desplegable.elegida();
  const una = ({ id, nombre, titulo, dibujo, detalle, tono, avisa }: Linea): HTMLElement => {
    const boton = el(
      'button',
      {
        class: 'despacho__linea',
        type: 'button',
        'data-linea': id,
        title: [titulo ?? nombre, avisa].filter(Boolean).join(' · '),
        ...(id === elegida ? { 'aria-current': 'true' } : {}),
        ...(avisa ? { 'data-avisa': '' } : {}),
      },
      dibujo?.() ?? null,
      el('span', {}, nombre),
      detalle ? el('small', tono ? { 'data-tono': tono } : {}, detalle) : null,
      avisa ? el('span', { class: 'oculto-visual' }, avisa) : null,
    );
    boton.addEventListener('click', () => escoger(id));
    return el('li', {}, boton);
  };
  const uno = ({ id, titulo, lineas, cerrado }: GrupoLineas): Hijo[] => {
    if (!lineas.length) return [];
    if (!titulo) return lineas.map(una);
    const clave = `${elemento}/${id}`;
    const abierto = abiertos.get(clave) ?? (!cerrado || lineas.some((x) => x.id === elegida));
    const boton = el(
      'button',
      {
        class: 'despacho__grupo',
        type: 'button',
        'data-linea': `grupo-${id}`,
        'aria-expanded': String(abierto),
      },
      el('span', {}, titulo),
      el('small', {}, String(lineas.length)),
    );
    boton.addEventListener('click', () => {
      abiertos.set(clave, !abierto);
      sonar('boton');
      repintar();
    });
    return [el('li', {}, boton), ...(abierto ? lineas.map(una) : [])];
  };
  const { otras } = desplegable;
  const lista = otras
    ? el(
        'select',
        { class: 'despacho__otras', 'aria-label': otras.texto, 'data-linea': 'otras' },
        el('option', { value: '' }, otras.texto),
        ...otras.opciones().map(([id, nombre]) => el('option', { value: id }, nombre)),
      )
    : null;
  lista?.addEventListener('change', () => {
    if (lista.value) escoger(lista.value);
  });
  return el(
    'ul',
    { class: 'despacho__lineas', 'aria-label': tituloElemento(elemento) },
    ...desplegable.grupos().flatMap(uno),
    lista ? el('li', {}, lista) : null,
  );
}

function crearDespacho(): NonNullable<typeof abierto> {
  const focoAntes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let actual = '';
  const lista = el('ul', { class: 'despacho__lista' });
  const tituloLista = el('p', { class: 'despacho__apartado' });
  const nav = el(
    'nav',
    { class: 'despacho__nav', 'aria-label': t('juego.despacho.lista') },
    tituloLista,
    lista,
  );
  const titulo = el('h2', { class: 'despacho__titulo', id: 'despacho-titulo' });
  const iconoTitulo = el('span', { class: 'despacho__icono' });
  const cerrarBoton = el(
    'button',
    {
      class: 'ventana__cerrar',
      type: 'button',
      'aria-label': t('juego.despacho.cerrar'),
      title: t('juego.despacho.cerrar'),
    },
    '✕',
  );
  const cuerpo = el('div', { class: 'despacho__cuerpo' });
  const lateral = el('aside', {
    class: 'despacho__lateral',
    'aria-label': t('juego.despacho.lateral'),
  });
  const elemento = el(
    'section',
    {
      class: 'despacho',
      role: 'dialog',
      'aria-modal': 'false',
      'aria-labelledby': 'despacho-titulo',
      tabindex: -1,
    },
    nav,
    el(
      'div',
      { class: 'despacho__centro' },
      el('header', { class: 'despacho__cabecera' }, iconoTitulo, titulo, cerrarBoton),
      cuerpo,
    ),
    lateral,
  );

  const botones = (): HTMLButtonElement[] => [
    ...lista.querySelectorAll<HTMLButtonElement>('.despacho__elemento'),
  ];
  /** El desplegable de la sección a la vista: se recoge pulsándola otra vez. */
  let recogido = false;
  const pintarDesplegable = (): void => {
    const foco = lista.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.linea
      : undefined;
    lista.querySelector('.despacho__lineas')?.remove();
    const desplegable = desplegableDe(actual);
    for (const boton of botones()) {
      const suyo = boton.dataset.elemento!;
      if (!desplegableDe(suyo)) continue;
      boton.setAttribute('aria-expanded', String(suyo === actual && !recogido));
    }
    ponerTitulo(titulo, actual, desplegable);
    if (!desplegable || recogido) return;
    const lineas = crearLineas(actual, desplegable, {
      escoger: (id) => {
        if (id === desplegable.elegida()) return;
        sonar('despachoIr');
        desplegable.elegir(id);
        verLoEscogido();
      },
      repintar: pintarDesplegable,
    });
    botones()
      .find((x) => x.dataset.elemento === actual)
      ?.after(lineas);
    if (foco !== undefined)
      [...lineas.querySelectorAll<HTMLElement>('[data-linea]')]
        .find((x) => x.dataset.linea === foco)
        ?.focus({ preventScroll: true });
  };
  const verLoEscogido = (): void => {
    cuerpo.replaceChildren(centro(actual));
    cuerpo.scrollTop = 0;
    pintarDesplegable();
    pintarLateral();
    void animar(cuerpo, [{ opacity: 0 }, { opacity: 1 }], DURACIONES.pestana);
  };
  const pintarNotas = (): void => {
    for (const boton of botones()) {
      boton.querySelector('.despacho__nota')?.remove();
      const nota = entorno.nota?.(boton.dataset.elemento!);
      if (nota) boton.append(nota);
    }
  };
  const pintarLateral = (): void => {
    pintarNotas();
    if (!lista.querySelector('select:focus')) pintarDesplegable();
    const hijos = entorno.lateral?.(actual) ?? [];
    lateral.hidden = hijos.length === 0;
    elemento.classList.toggle('despacho--sin-lateral', lateral.hidden);
    // (Lo que tenga el foco no se quita de debajo.)
    if (lateral.contains(document.activeElement)) return;
    lateral.replaceChildren(...hijos.filter((h): h is Node => h instanceof Node));
  };
  const ir = (destino: string): void => {
    const apartado = apartadoDe(destino)!;
    const cambiaApartado = apartadoDe(actual) !== apartado;
    // (Lo que se abre se ve desplegado; solo se recoge al pulsar la sección otra vez.)
    recogido = false;
    actual = destino;
    ultimoDe.set(apartado, destino);
    elemento.dataset.actual = destino;
    if (cambiaApartado) {
      tituloLista.textContent = t(`juego.secciones.apartados.${apartado}`);
      lista.replaceChildren(
        ...APARTADOS.find((a) => a.id === apartado)!.elementos.map((id) => {
          const boton = el(
            'button',
            { class: 'despacho__elemento', type: 'button', 'data-elemento': id },
            icono(iconoElemento(id)!),
            // Guion de corte invisible: solo se ve si la palabra no cabe en la columna.
            el('span', {}, nombreElemento(id).replace(/(Teleco|Adminis)(muni|tra)/, '$1\u00ad$2')),
          );
          boton.addEventListener('click', () => {
            if (id === actual) {
              if (!desplegableDe(id)) return;
              recogido = !recogido;
              sonar('boton');
              pintarDesplegable();
              return;
            }
            sonar('despachoIr');
            ir(id);
          });
          return el('li', {}, boton);
        }),
      );
    }
    for (const boton of botones()) {
      const elegido = boton.dataset.elemento === destino;
      if (elegido) boton.setAttribute('aria-current', 'page');
      else boton.removeAttribute('aria-current');
      boton.tabIndex = elegido ? 0 : -1;
    }
    iconoTitulo.replaceChildren(icono(iconoElemento(destino)!));
    cuerpo.replaceChildren(centro(destino));
    cuerpo.scrollTop = 0;
    pintarDesplegable();
    pintarLateral();
    void animar(cuerpo, [{ opacity: 0 }, { opacity: 1 }], DURACIONES.pestana);
    avisar();
  };

  lista.addEventListener('keydown', (evento) =>
    recorrer(evento, [...lista.querySelectorAll('button')]),
  );
  const dejarDeMirar = alCambiarLineas(pintarDesplegable);
  // Cualquier botón con «data-ir» (un ministerio del Consejo, una acción del lateral) lleva a él.
  elemento.addEventListener('click', (evento) => {
    const destino = (evento.target as Element).closest<HTMLElement>('[data-ir]')?.dataset.ir;
    if (!destino) return;
    const [id, pestana] = destino.split('/');
    sonar('despachoIr');
    abrirElemento(id!, pestana);
  });
  elemento.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape' || evento.defaultPrevented) return;
    // Que el Escape no llegue también al mapa (quitaría la selección).
    evento.preventDefault();
    evento.stopPropagation();
    cerrar();
  });
  const alCambiarPantalla = (): void =>
    entorno.alCambiar?.(elemento.getBoundingClientRect().right || 0);
  const cerrar = (alInstante = false): void => {
    if (abierto?.elemento !== elemento) return;
    abierto = null;
    window.removeEventListener('resize', alCambiarPantalla);
    dejarDeMirar();
    ocultarInformacion();
    retirar(elemento, alReves(FOTOGRAMAS_DESPACHO), DURACIONES.cerrarVentana, alInstante);
    entorno.alCambiar?.(0);
    if (!alInstante) sonar('cerrar');
    if (elemento.contains(document.activeElement) || document.activeElement === document.body) {
      if (focoAntes?.isConnected) focoAntes.focus({ preventScroll: true });
    }
    avisar();
  };
  cerrarBoton.addEventListener('click', () => cerrar());
  window.addEventListener('resize', alCambiarPantalla);
  document.body.appendChild(elemento);
  sonar('despachoAbrir');
  void animar(elemento, FOTOGRAMAS_DESPACHO, DURACIONES.abrirVentana);
  // Cuando ya se sabe cuánto mide.
  queueMicrotask(() => {
    if (abierto?.elemento === elemento) alCambiarPantalla();
  });
  return {
    elemento,
    cuerpo,
    get actual() {
      return actual;
    },
    ir,
    pintarLateral,
    cerrar,
  };
}

export interface Carril {
  readonly elemento: HTMLElement;
  /** Atiende una tecla de la pantalla; devuelve si era del carril. */
  alTeclear(evento: KeyboardEvent): boolean;
  /** Abre el despacho en un apartado (o lo cierra, si ya lo enseñaba). */
  alternarApartado(id: string, conFoco?: boolean): void;
  destruir(): void;
}

/** ¿Se está escribiendo en un campo? Entonces las letras no son atajos. */
function escribiendo(destino: EventTarget | null): boolean {
  return (
    destino instanceof HTMLElement &&
    (destino.isContentEditable ||
      ['TEXTAREA', 'SELECT'].includes(destino.tagName) ||
      // (Un deslizador no se escribe.)
      (destino.tagName === 'INPUT' && (destino as HTMLInputElement).type !== 'range'))
  );
}

/** El carril de los apartados; `herramientas` (sonido, capas, buscador), al final. */
export function crearCarril(herramientas: readonly HTMLElement[] = []): Carril {
  const botones = APARTADOS.map((apartado, i) => {
    const nombre = t(`juego.secciones.apartados.${apartado.id}`);
    const tecla = apartado.tecla.toUpperCase();
    const boton = el(
      'button',
      {
        class: 'carril__apartado',
        type: 'button',
        'data-apartado': apartado.id,
        'aria-keyshortcuts': tecla,
        'aria-pressed': 'false',
        title: t('juego.despacho.atajo', { apartado: nombre, tecla }),
        tabindex: i === 0 ? 0 : -1,
      },
      icono(apartado.icono as NombreIcono),
      el('span', {}, ...etiquetaConAtajo(nombre, apartado.tecla)),
    );
    boton.addEventListener('click', (evento) => alternarApartado(apartado.id, evento.detail === 0));
    return boton;
  });
  const lista = el('ul', { class: 'carril__lista' }, ...botones.map((b) => el('li', {}, b)));
  lista.addEventListener('keydown', (evento) => recorrer(evento, botones));
  const elemento = el(
    'nav',
    { class: 'carril', 'aria-label': t('juego.secciones.etiqueta') },
    lista,
    herramientas.length > 0 ? el('div', { class: 'carril__herramientas' }, ...herramientas) : null,
  );
  const marcar = (): void => {
    const aLaVista = despachoAbierto();
    const apartado = aLaVista ? apartadoDe(aLaVista.actual) : null;
    for (const boton of botones) {
      boton.setAttribute('aria-pressed', String(boton.dataset.apartado === apartado));
    }
  };
  oyentes.add(marcar);

  function alternarApartado(id: string, conFoco = true): void {
    const apartado = APARTADOS.find((a) => a.id === id);
    if (!apartado) return;
    ocultarInformacion();
    const aLaVista = despachoAbierto();
    if (aLaVista && apartadoDe(aLaVista.actual) === id) {
      cerrarDespacho();
      return;
    }
    if (aLaVista) sonar('despachoIr');
    const despacho = abrirElemento(ultimoDe.get(id) ?? apartado.elementos[0]!);
    if (conFoco) {
      despacho?.elemento.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    }
  }

  return {
    elemento,
    alternarApartado,
    destruir() {
      oyentes.delete(marcar);
      cerrarDespacho(true);
    },
    alTeclear(evento) {
      if (evento.ctrlKey || evento.altKey || evento.metaKey || evento.defaultPrevented) {
        return false;
      }
      if (escribiendo(evento.target) || evento.key.length !== 1) return false;
      const apartado = APARTADOS.find((a) => a.tecla === evento.key.toLowerCase());
      if (!apartado) return false;
      evento.preventDefault();
      alternarApartado(apartado.id, true);
      return true;
    },
  };
}
