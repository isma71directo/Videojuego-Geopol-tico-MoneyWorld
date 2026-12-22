/**
 * Los cambios del presupuesto en palabras (ajustes f19-a2 y f19-a3): qué se ha decidido y desde
 * cuándo vale, para la vista general y para la pestaña «Presupuesto» de cada ministerio.
 */
import { dolares, enteros, porcentaje, puntos } from '../compartido/formato';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { FuenteAyuda, Propuesta } from '../sim/acreedores';
import { DEFINICIONES, type Impuesto, type ValorImpuesto } from '../sim/impuestos';
import type { CambioPresupuesto, CambioProgramado, Ministerio } from '../sim/presupuesto';
import { el } from './dom';

/** «+5,0 %» o «−3,0 %» (de un factor o de una subida en tanto por uno). */
export const cambioEnPorcentaje = (tantoPorUno: number): string =>
  `${tantoPorUno >= 0 ? '+' : '−'}${porcentaje(Math.abs(tantoPorUno) * 100)}`;

const nombreMinisterio = (ministerio: Ministerio | 'todos'): string =>
  ministerio === 'todos'
    ? t('juego.cambios.todos')
    : t(`juego.secciones.ministerios.${ministerio}.nombre`);

/** Cómo se llama cada país (la pantalla lo pone al tener los datos; si no, su código). */
let nombrePais: (id: string) => string | undefined = () => undefined;

/** Pone de dónde salen los nombres de los países (para «préstamo de China»). */
export function ponerNombresDePaises(nombres: (id: string) => string | undefined): void {
  nombrePais = nombres;
}

/** Una propuesta a los acreedores en palabras: «5 años más de plazo», «quita del 20,0 %». */
export function textoPropuesta(propuesta: Propuesta): string {
  if (propuesta.tipo === 'plazo') {
    return propuesta.anios === 1
      ? t('juego.acreedores.propuesta.plazoUno')
      : t('juego.acreedores.propuesta.plazo', { n: propuesta.anios });
  }
  if (propuesta.tipo === 'interes') {
    return t('juego.acreedores.propuesta.interes', { n: puntos(propuesta.puntos) });
  }
  return t('juego.acreedores.propuesta.quita', { n: porcentaje(propuesta.parte * 100) });
}

/** Quien presta, en palabras: «línea preventiva del FMI», «préstamo de China». */
export function textoFuente(fuente: FuenteAyuda, prestamista: string | null): string {
  return t(`juego.acreedores.fuentes.${fuente}`, {
    pais: prestamista ? (nombrePais(prestamista) ?? prestamista) : '',
  });
}

/** Los cambios que son de los impuestos (Fase 21). */
export const ES_DE_IMPUESTOS: ReadonlySet<CambioPresupuesto['tipo']> = new Set([
  'impuesto',
  'crearImpuesto',
  'quitarImpuesto',
]);

const DECIMALES = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
/** Un tipo con su unidad: «21 %», «25 $/t». */
export const textoTipo = (impuesto: Impuesto, tipo: number): string =>
  `${DECIMALES.format(tipo)} ${DEFINICIONES[impuesto].unidad}`;

/** Los tipos de un impuesto en palabras: «21 %, 10 % y 4 %», «de 19 % a 45 %». */
export function textoValorImpuesto(impuesto: Impuesto, valor: ValorImpuesto): string {
  if (typeof valor === 'number') return textoTipo(impuesto, valor);
  if (Array.isArray(valor)) {
    if (valor.length === 0) return textoTipo(impuesto, 0);
    const primero = textoTipo(impuesto, valor[0]!.tipo);
    const ultimo = textoTipo(impuesto, valor.at(-1)!.tipo);
    return valor.length === 1 ? primero : t('juego.impuestos.deA', { primero, ultimo });
  }
  return Object.values(valor)
    .map((tipo) => textoTipo(impuesto, tipo))
    .join(' · ');
}

/** Un cambio en palabras: «Sanidad: programas +10,0 % (subida anual)». */
export function describirCambio(cambio: CambioPresupuesto): string {
  switch (cambio.tipo) {
    case 'partida':
      return t('juego.cambios.partida', {
        ministerio: nombreMinisterio(cambio.ministerio),
        partida:
          cambio.partida === 'todas'
            ? t('juego.cambios.todoElGasto')
            : t(`juego.presupuesto.partidas.${cambio.partida}`).toLowerCase(),
        cambio: cambioEnPorcentaje(cambio.factor - 1),
        cuando: t(`juego.cambios.cuando.${cambio.cuando}`),
      });
    case 'sueldos':
      return t('juego.cambios.sueldos', {
        ministerio: nombreMinisterio(cambio.ministerio),
        cambio: cambioEnPorcentaje(cambio.subida),
        cuando: t(`juego.cambios.cuando.${cambio.cuando}`),
      });
    case 'puestos':
      return t(cambio.cantidad > 0 ? 'juego.cambios.puestos' : 'juego.cambios.despidos', {
        ministerio: nombreMinisterio(cambio.ministerio),
        cantidad: enteros(Math.abs(cambio.cantidad)),
      });
    case 'pensiones':
      return cambio.revalorizacion === null
        ? t('juego.cambios.pensionesIpc')
        : t('juego.cambios.pensiones', { cambio: cambioEnPorcentaje(cambio.revalorizacion) });
    case 'prestacion':
      return t('juego.cambios.prestacion', { dinero: dolares(cambio.prestacionParado) });
    case 'emision':
      return t('juego.cambios.emision', { dinero: dolares(cambio.importe) });
    case 'recompra':
      return t('juego.cambios.recompra', { dinero: dolares(cambio.importe) });
    case 'tesoro':
      return t(cambio.automatico ? 'juego.cambios.tesoroAutomatico' : 'juego.cambios.tesoroManual');
    case 'impuesto':
    case 'crearImpuesto':
    case 'quitarImpuesto':
      return t(`juego.cambios.${cambio.tipo}`, {
        impuesto: t(`juego.impuestos.nombres.${cambio.impuesto}`),
        valor: 'valor' in cambio ? textoValorImpuesto(cambio.impuesto, cambio.valor) : '',
      });
    case 'acuerdo':
      return t('juego.cambios.acuerdo', { propuesta: textoPropuesta(cambio.propuesta) });
    case 'ayuda':
      return t('juego.cambios.ayuda', {
        fuente: textoFuente(cambio.fuente, cambio.prestamista),
      });
  }
}

/** ¿Toca este cambio a `ministerio`? (Los de «todos», a todos.) */
export function tocaA(cambio: CambioPresupuesto, ministerio: Ministerio): boolean {
  if (cambio.tipo === 'partida' || cambio.tipo === 'sueldos') {
    return cambio.ministerio === 'todos' || cambio.ministerio === ministerio;
  }
  if (cambio.tipo === 'puestos') return cambio.ministerio === ministerio;
  // Cada impuesto es de su ministerio (tarea f24-t2), y todos los lleva Hacienda.
  if ('impuesto' in cambio) {
    return ministerio === 'economia' || DEFINICIONES[cambio.impuesto].ministerio === ministerio;
  }
  // La deuda y el Tesoro son de Economía y Hacienda.
  if (
    cambio.tipo === 'emision' ||
    cambio.tipo === 'recompra' ||
    cambio.tipo === 'tesoro' ||
    cambio.tipo === 'acuerdo' ||
    cambio.tipo === 'ayuda'
  ) {
    return ministerio === 'economia';
  }
  // Las pensiones y la prestación por parado son de Trabajo y Seguridad Social.
  return ministerio === 'trabajo';
}

/** La lista de cambios pendientes, cada uno con el día en que vale (o null si no hay). */
export function listaDePendientes(pendientes: readonly CambioProgramado[]): HTMLElement | null {
  if (pendientes.length === 0) return null;
  return el(
    'section',
    { class: 'cambios-pendientes', 'aria-label': t('juego.cambios.pendientes') },
    el('h3', { class: 'panel-pais__apartado' }, t('juego.cambios.pendientes')),
    el(
      'ul',
      { class: 'cambios-pendientes__lista' },
      ...[...pendientes]
        .sort((a, b) => a.desde.localeCompare(b.desde))
        .map(({ cambio, desde }) =>
          el(
            'li',
            {},
            el('span', {}, describirCambio(cambio)),
            el(
              'time',
              { datetime: desde },
              t('juego.cambios.desde', { fecha: formatearFechaLarga(desde) }),
            ),
          ),
        ),
    ),
  );
}
