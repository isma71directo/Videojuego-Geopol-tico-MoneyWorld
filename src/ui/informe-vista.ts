/**
 * Informes › Informe del mes (tarea f30-t3): cómo ha cerrado el país, qué ha cambiado y por qué, lo que ha
 * pasado en casa y fuera, lo que ven los asesores (para aplicarlo aquí mismo) y lo que espera una
 * respuesta. Lo prepara src/sim/informe.ts; aquí se le ponen las palabras.
 */
import { escenaInforme } from '../av/escena-informe';
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFecha } from '../compartido/fechas';
import { dineroConSigno, dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { completarPreferencias } from '../sim/avisos';
import {
  DATOS_INFORME,
  informeDe,
  MEJOR_BAJANDO,
  mesesConInforme,
  SIN_TONO,
  valorDe,
  type CierreMes,
  type DatoInforme,
  type Informe,
  type Situacion,
} from '../sim/informe';
import type { Partida } from '../sim/partida';
import { guardarAjuste, leerAjuste } from './ajustes';
import { avisosDelEquipo } from './asesores-vista';
import { minigrafico } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { loQueEspera, type OpcionesGobierno } from './consejo-vista';
import { el, type Hijo } from './dom';
import { nota, titulo } from './gobierno-piezas';
import { conSigno, iconoDelHecho, nombrePais, titularDe } from './hechos-vista';
import { importanciaDe, IMPORTANTE } from './noticias';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/informe.css';

const c = 'juego.informe';

const ICONO: Record<DatoInforme, NombreIcono> = {
  popularidad: 'popularidad',
  crecimiento: 'crecimiento',
  paro: 'paro',
  precios: 'inflacion',
  ingresos: 'impuestos',
  gastos: 'presupuesto',
  saldo: 'tesoreria',
  deuda: 'deuda',
  tesoreria: 'hacienda',
};
const EN_TANTO: ReadonlySet<DatoInforme> = new Set(['crecimiento', 'paro', 'precios']);

const FORMATO_MES = new Intl.DateTimeFormat('es', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
/** «marzo de 2010». */
export const nombreDelMes = (mes: string): string =>
  FORMATO_MES.format(new Date(`${mes}-01T00:00Z`));

/** El valor de un dato, y su cambio, ya escritos. */
function escribir(dato: DatoInforme, valor: number): string {
  if (dato === 'popularidad') return `${Math.round(valor)} %`;
  if (dato === 'crecimiento') return `${valor > 0 ? '+' : ''}${porcentaje(valor * 100)}`;
  if (EN_TANTO.has(dato)) return porcentaje(valor * 100);
  return dato === 'saldo' ? dineroConSigno(valor) : dolares(valor);
}
const redondo = (n: number): number => Math.round(n * 10) / 10;
function escribirCambio(dato: DatoInforme, cambio: number): string {
  if (dato === 'popularidad' || EN_TANTO.has(dato)) {
    const puntos = redondo(EN_TANTO.has(dato) ? cambio * 100 : cambio);
    return puntos === 0 ? t(`${c}.igual`) : t(`${c}.puntos`, { n: conSigno(puntos) });
  }
  return Math.abs(cambio) < 1e6
    ? t(`${c}.igual`)
    : `${cambio > 0 ? '+' : ''}${dineroConSigno(cambio)}`;
}
function tonoDelCambio(dato: DatoInforme, cambio: number): 'bien' | 'mal' | 'neutro' {
  const minimo = dato === 'popularidad' ? 0.05 : EN_TANTO.has(dato) ? 0.0005 : 1e6;
  if (SIN_TONO.has(dato) || Math.abs(cambio) < minimo) return 'neutro';
  return cambio > 0 !== MEJOR_BAJANDO.has(dato) ? 'bien' : 'mal';
}

/** Un dato: cuánto, cuánto ha cambiado en el mes, cómo estaba hace un año y su línea. */
function dato(
  id: DatoInforme,
  { cierre, anterior, haceUnAno }: Informe,
  cierres: readonly CierreMes[],
): HTMLElement {
  const valor = valorDe(cierre, id);
  const cambio = anterior && valor - valorDe(anterior, id);
  const serie = cierres.filter(({ mes }) => mes <= cierre.mes).map((x) => valorDe(x, id));
  const nombre = t(`${c}.datos.${id}`);
  return el(
    'li',
    { class: 'informe__dato', 'data-dato': id },
    el('span', { class: 'informe__nombre' }, icono(ICONO[id]), nombre),
    el('strong', {}, escribir(id, valor)),
    cambio === null
      ? null
      : el(
          'span',
          { class: 'informe__cambio', 'data-tono': tonoDelCambio(id, cambio) },
          escribirCambio(id, cambio),
        ),
    serie.length > 2
      ? minigrafico(serie.slice(-13), { etiqueta: t(`${c}.linea`, { dato: nombre }) })
      : null,
    haceUnAno
      ? el('small', {}, t(`${c}.haceUnAno`, { valor: escribir(id, valorDe(haceUnAno, id)) }))
      : null,
  );
}

/** El titular del mes. */
export function titularDelInforme({ titular, situacion }: Informe): string {
  switch (titular.clave) {
    case 'suceso':
    case 'oportunidad':
      return titularDe(titular.hecho);
    case 'popularidadSube':
    case 'popularidadBaja':
      return t(`${c}.titulares.${titular.clave}`, {
        n: redondo(titular.valor).toLocaleString('es'),
      });
    case 'paroSube':
    case 'paroBaja':
      return t(`${c}.titulares.${titular.clave}`, { n: porcentaje(titular.valor * 100) });
    case 'recesion':
      return t(`${c}.titulares.recesion`);
    default:
      return t(`${c}.titulares.tranquilo.${situacion}`);
  }
}

/** Por qué ha cambiado la popularidad: las partes que suman el cambio. */
function porQue({ popularidad, cierre, anterior }: Informe): Hijo[] {
  if (!popularidad || !anterior) return [];
  const partes = [
    ['total', cierre.popularidad - anterior.popularidad],
    ['sucesos', popularidad.sucesos],
    ['decisiones', popularidad.decisiones],
    ['deuda', popularidad.deuda],
    ['servicios', popularidad.servicios],
    ['resto', popularidad.resto],
  ] as const;
  return [
    titulo(t(`${c}.porQue`)),
    el(
      'ul',
      { class: 'informe__porque' },
      ...partes.map(([id, valor]) =>
        el(
          'li',
          { 'data-parte': id },
          el('span', {}, t(`${c}.partes.${id}`)),
          el(
            'strong',
            { 'data-tono': tonoDelCambio('popularidad', valor) },
            escribirCambio('popularidad', valor),
          ),
        ),
      ),
    ),
  ];
}

/** Una lista de lo que ha pasado; cada cosa abre su ventana. */
function lista(
  hechos: readonly Acontecimiento[],
  abrir: (hecho: Acontecimiento) => void,
  conPopularidad: boolean,
): HTMLElement {
  return el(
    'ul',
    { class: 'informe__hechos' },
    ...hechos.map((hecho) => {
      const boton = el(
        'button',
        { type: 'button', 'data-hecho': hecho.id, 'data-foco': `hecho-${hecho.id}` },
        icono(iconoDelHecho(hecho)),
        el(
          'span',
          {},
          titularDe(hecho),
          el('small', {}, conPopularidad ? formatearFecha(hecho.fecha) : nombrePais(hecho.pais)),
        ),
        conPopularidad && Math.abs(hecho.popularidad) >= 0.05
          ? el(
              'span',
              { class: 'informe__cambio', 'data-tono': hecho.popularidad > 0 ? 'bien' : 'mal' },
              t(`${c}.popularidad`, { n: conSigno(redondo(hecho.popularidad)) }),
            )
          : null,
      );
      boton.addEventListener('click', () => abrir(hecho));
      return el('li', {}, boton);
    }),
  );
}

/** Cuántas cosas del país y de fuera se cuentan. */
const DEL_PAIS = 6;
const DE_FUERA = 5;

/** Lo más importante que ha pasado fuera ese mes. */
function delMundo(partida: Partida, mes: string): Acontecimiento[] {
  const propio = partida.jugador.paisId;
  const hechos = Object.entries(partida.paises)
    .filter(([id]) => id !== propio)
    .flatMap(([, estado]) => (estado.historial ?? []).filter(({ fecha }) => fecha.startsWith(mes)))
    .map((hecho) => ({ hecho, importa: importanciaDe(hecho, partida) }))
    .filter(({ importa }) => importa >= IMPORTANTE)
    .sort((a, b) => b.importa - a.importa || b.hecho.fecha.localeCompare(a.hecho.fecha))
    .map(({ hecho }) => hecho);
  // (Primero, uno de cada clase de noticia: así no salen cinco iguales.)
  const primeros = hechos.filter((h, i) => hechos.findIndex((x) => x.tipo === h.tipo) === i);
  const repetidos = hechos.filter((h) => !primeros.includes(h));
  return [...primeros, ...repetidos].slice(0, DE_FUERA);
}

export interface OpcionesInforme extends OpcionesGobierno {
  abrir: (hecho: Acontecimiento) => void;
  /** Se ha abierto el último informe. */
  alVer: () => void;
}

/** El mes que se mira (null, el último). */
let mirado: string | null = null;

/** Vuelve al último informe (al pulsar el botón de la barra o al empezar otra partida). */
export function mirarUltimoInforme(): void {
  mirado = null;
}

/** ¿Hay un informe que no se ha abierto? */
export function informeSinVer(partida: Partida): boolean {
  const ultimo = mesesConInforme(partida)[0];
  return ultimo !== undefined && (partida.informeVisto ?? '') < ultimo;
}

/** Abrirlo solo cada mes, parando la partida: es la preferencia de ese aviso (tarea f30-t2). */
function abrirSolo(repintar: () => void): HTMLElement {
  const avisos = completarPreferencias(leerAjuste('avisos'));
  const casilla = el('input', {
    type: 'checkbox',
    checked: avisos.informe.leves === 'para',
    'data-foco': 'abrir-solo',
  });
  casilla.addEventListener('change', () => {
    guardarAjuste('avisos', { ...avisos, informe: { leves: casilla.checked ? 'para' : 'guarda' } });
    repintar();
  });
  return el('label', { class: 'informe__solo' }, casilla, el('span', {}, t(`${c}.abrirSolo`)));
}

/** La ilustración se guarda: al repintar el informe no vuelve a empezar su animación. */
let dibujada: { clave: string; escena: SVGSVGElement } | null = null;
function ilustracion(pais: string, situacion: Situacion): SVGSVGElement {
  const clave = `${pais}-${situacion}`;
  if (dibujada?.clave !== clave) dibujada = { clave, escena: escenaInforme(pais, situacion) };
  return dibujada.escena;
}

export function vistaInforme(opciones: OpcionesInforme): VistaRefrescable {
  const { partida, abrir } = opciones;
  const vista = crearVista('gob informe', (elemento) => {
    const meses = mesesConInforme(partida);
    const mes = mirado && meses.includes(mirado) ? mirado : meses[0];
    const informe = mes ? informeDe(partida, mes) : null;
    if (!mes || !informe) {
      elemento.replaceChildren(nota(t(`${c}.vacio`)));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const esUltimo = mes === meses[0];
    if (esUltimo && informeSinVer(partida)) {
      partida.informeVisto = mes;
      opciones.alVer();
    }
    const ir = (otro: string | undefined, clave: 'anterior' | 'siguiente'): HTMLElement => {
      const boton = el(
        'button',
        {
          type: 'button',
          class: 'informe__ir',
          'data-foco': `ir-${clave}`,
          'aria-label': t(`${c}.${clave}`),
          title: t(`${c}.${clave}`),
          disabled: !otro,
        },
        clave === 'anterior' ? '‹' : '›',
      );
      boton.addEventListener('click', () => {
        mirado = otro === meses[0] ? null : otro!;
        sonar('pagina');
        repintar();
      });
      return boton;
    };
    const lugar = meses.indexOf(mes);
    const cierres = partida.paises[partida.jugador.paisId]?.cierres ?? [];
    const fuera = delMundo(partida, mes);
    elemento.replaceChildren(
      el(
        'header',
        { class: 'informe__portada', 'data-situacion': informe.situacion },
        ilustracion(partida.jugador.paisId, informe.situacion),
        el(
          'div',
          { class: 'informe__meses' },
          ir(meses[lugar + 1], 'anterior'),
          el('span', {}, nombreDelMes(mes)),
          ir(meses[lugar - 1], 'siguiente'),
        ),
        el('h3', {}, titularDelInforme(informe)),
        el(
          'p',
          { class: 'informe__situacion' },
          el('strong', {}, t(`${c}.situaciones.${informe.situacion}.nombre`)),
          ' ',
          t(`${c}.situaciones.${informe.situacion}.texto`),
        ),
      ),
      el(
        'ul',
        { class: 'informe__datos', 'aria-label': t(`${c}.cifras`) },
        ...DATOS_INFORME.map((id) => dato(id, informe, cierres)),
      ),
      ...porQue(informe).filter((x): x is HTMLElement => x instanceof Node),
      titulo(t(`${c}.enElPais`)),
      informe.hechos.length > 0
        ? lista(informe.hechos.slice(0, DEL_PAIS), abrir, true)
        : nota(t(`${c}.nadaEnElPais`)),
      ...(informe.hechos.length > DEL_PAIS
        ? [nota(t(`${c}.yMas`, { n: informe.hechos.length - DEL_PAIS }))]
        : []),
      // Lo que se puede hacer ahora solo sale en el último: en los demás ya ha pasado.
      ...(esUltimo ? loDeAhora(opciones, repintar) : []),
      titulo(t(`${c}.enElMundo`)),
      fuera.length > 0 ? lista(fuera, abrir, false) : nota(t(`${c}.nadaFuera`)),
      abrirSolo(repintar),
    );
  });
  return vista;
}

/** Los avisos de los asesores, con sus soluciones, y lo que espera una respuesta en el Consejo. */
function loDeAhora(opciones: OpcionesInforme, repintar: () => void): HTMLElement[] {
  const avisos = avisosDelEquipo(opciones, repintar);
  const espera = loQueEspera(opciones.partida);
  return [
    titulo(t(`${c}.asesores`), avisos.length),
    ...(avisos.length > 0 ? avisos : [nota(t('juego.asesores.ninguno'))]),
    ...(espera.length > 0
      ? [
          titulo(t(`${c}.pendientes`), espera.length),
          el('ul', { class: 'mando__consejo' }, ...espera),
        ]
      : []),
  ];
}
