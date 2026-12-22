/**
 * Economía › Bancos (tarea f28-t1): los bancos del país, uno a uno, el precio de la vivienda y lo que
 * el Gobierno les exige. Al mover un mando se ve lo que cambiaría en dos años, antes de aplicarlo. Lo
 * aplica el motor (src/sim/regulacion.ts).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  burbujaDe,
  estadoDe,
  prestado,
  prestadoEnCasa,
  riesgoDeEstallido,
  solvencia,
  sumar,
  viviendaEnUnAnio,
  type Banca,
  type Banco,
  type Regulacion,
} from '../sim/banca';
import { creditoDelPais } from '../sim/banca-publica';
import type { PaisConDatos } from '../sim/acontecimientos';
import type { EconomiaPais } from '../sim/economia';
import { preverVentaDeBanco } from '../sim/inversion';
import type { AccionBanca } from '../sim/politica-bancaria';
import type { Partida } from '../sim/partida';
import {
  ajustar,
  costeDeRegular,
  impedimentoRegular,
  LIMITES_REGULACION,
  preverRegulacion,
  type ClaveRegulacion,
} from '../sim/regulacion';
import { borradorAcuerdo, panelAcuerdos } from './bancos-acuerdos';
import { panelExterior, panelGarantia, type PreparadoFuera } from './bancos-exterior';
import { graficosBancos } from './bancos-graficos';
import { comparacion } from './bancos-prevision';
import { panelPublica, ventaDeBanco } from './bancos-publica';
import { panelCentro } from './bancos-centro';
import { lineaSocio, panelSocio, type PreparadoSocio } from './bancos-socio';
import { crearDeslizador } from './componentes/deslizador';
import { emblemaBanco } from './componentes/emblema-banco';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { conSigno } from './hechos-vista';
import { nombreDelBanco } from './nombres-bancos';
import './estilos/banco-central.css';
import './estilos/moneda.css';
import './estilos/bancos.css';

export interface OpcionesBancos {
  partida: Partida;
  /** Manda al motor lo que se decide. */
  decidir: (accion: AccionBanca) => void;
  /** Abre la ventana de la crisis de un banco. */
  atender?: (hecho: string) => void;
}

const vistas = new Set<{ elemento: HTMLElement; pintar: () => void }>();

/** Pone al día la pestaña si está a la vista (cada mes y al decidir algo). */
export function refrescarBancos(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.pintar();
    else vistas.delete(vista);
  }
}

const apartado = (texto: string): HTMLElement => el('h3', { class: 'panel-pais__apartado' }, texto);
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
const ficha = (nombre: string, valor: string, detalle: string, tono?: string): HTMLElement =>
  el(
    'div',
    { class: 'fichas__dato', 'data-tono': tono },
    el('dt', {}, nombre),
    el('dd', {}, el('strong', {}, valor), el('span', {}, detalle)),
  );
const unDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
/** «20 %», «4,5 %»: sin decimales de sobra. */
const parte = (n: number): string => `${unDecimal.format(n)} %`;

/** Las cifras del conjunto: el crédito, la solidez, los impagos y la vivienda. */
function cabecera(banca: Banca, economia: EconomiaPais): HTMLElement {
  const { bancos, regulacion, exigido, vivienda } = banca;
  const privado = sumar(bancos, prestadoEnCasa);
  const total = creditoDelPais(banca);
  const antes = banca.serieCredito.at(-13);
  // (Sin contar la subida de los precios.)
  const crece = antes ? total / antes - 1 : null;
  const capital = (100 * sumar(bancos, (b) => b.capital)) / sumar(bancos, prestado);
  const impagos = (100 * sumar(bancos, (b) => b.morosidad * prestadoEnCasa(b))) / privado;
  const casa = 100 * viviendaEnUnAnio(vivienda);
  const riesgo = 100 * riesgoDeEstallido(banca, economia);
  const burbuja = Math.round(100 * (Math.exp(burbujaDe(vivienda)) - 1));
  return el(
    'dl',
    { class: 'fichas banco__fichas bancos__fichas' },
    ficha(
      t('juego.bancos.credito'),
      dolares(total * economia.nivelPrecios),
      crece === null
        ? t('juego.bancos.creditoNota')
        : t('juego.bancos.enUnAnio', { n: `${conSigno(Math.round(crece * 1000) / 10)} %` }),
    ),
    ficha(
      t('juego.bancos.capital'),
      parte(capital),
      t(`juego.bancos.${regulacion.capital > exigido ? 'exigidoSube' : 'exigido'}`, {
        n: parte(exigido),
        hasta: parte(regulacion.capital),
      }),
      capital < exigido ? 'mal' : undefined,
    ),
    ficha(
      t('juego.bancos.impagos'),
      parte(impagos),
      t('juego.bancos.impagosNota'),
      impagos > 10 ? 'mal' : undefined,
    ),
    ficha(
      t('juego.bancos.vivienda'),
      `${conSigno(Math.round(casa * 10) / 10)} %`,
      t(
        `juego.bancos.${vivienda.caida ? 'cayendo' : burbuja > 2 ? 'cara' : burbuja < -2 ? 'barata' : 'enSuPrecio'}`,
        { n: Math.abs(burbuja) },
      ),
    ),
    ficha(
      t('juego.bancos.estallido'),
      riesgo > 0 && riesgo < 1 ? t('juego.bancos.menosDeUno') : `${Math.round(riesgo)} %`,
      t('juego.bancos.estallidoNota'),
      riesgo >= 10 ? 'mal' : undefined,
    ),
  );
}

/** El capital de un banco frente al exigido: la raya marca lo que se le pide. */
function barraCapital(capital: number, exigido: number, estado: string): HTMLElement {
  const tope = Math.max(2 * exigido, capital);
  const ancho = Math.max(0, Math.min(100, (100 * capital) / tope));
  return el(
    'span',
    { class: 'bancos__barra', 'data-estado': estado, 'aria-hidden': 'true' },
    el('span', { style: `inline-size: ${ancho}%` }),
    el('i', { style: `inset-inline-start: ${(100 * exigido) / tope}%` }),
  );
}

function tablaBancos(
  partida: Partida,
  banca: Banca,
  economia: EconomiaPais,
  enVenta: number | null,
  alVender: (id: number | null) => void,
  socio: {
    preparado: PreparadoSocio | null;
    preparar: (id: number | null) => void;
    mover: (moviendo: boolean) => void;
    pintar: () => void;
  },
  decidir: (accion: AccionBanca) => void,
  atender?: (hecho: string) => void,
): HTMLElement {
  const pais = partida.jugador.paisId;
  const { nivelPrecios } = economia;
  const cabeza = (['nombre', 'prestado', 'capital', 'impagos', 'beneficio'] as const).map((c) =>
    el('th', { scope: 'col' }, t(`juego.bancos.tabla.${c}`)),
  );
  return el(
    'table',
    { class: 'banco__tabla bancos__tabla' },
    el('thead', {}, el('tr', {}, ...cabeza)),
    el(
      'tbody',
      {},
      ...banca.bancos.flatMap((b) => {
        const estado = estadoDe(b, banca);
        const capital = solvencia(b);
        const gana = b.beneficio * nivelPrecios;
        const fila = el(
          'tr',
          { 'data-banco': String(b.id) },
          el(
            'th',
            { scope: 'row' },
            el(
              'div',
              { class: 'bancos__quien' },
              emblemaBanco(pais, b.id, 30, b.crisis !== undefined),
              el(
                'div',
                {},
                el('span', { class: 'bancos__nombre' }, nombreDelBanco(pais, b.id)),
                el(
                  'span',
                  { class: 'bancos__estado', 'data-estado': estado },
                  [
                    t(`juego.bancos.estados.${b.crisis ? 'apuros' : estado}`),
                    b.publico === undefined ? '' : t('juego.bancos.publico'),
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ),
                lineaSocio(partida.paises[pais] as PaisConDatos, b),
                b.crisis && atender ? botonDecidir(b.crisis, atender) : null,
                b.publico !== undefined && !b.crisis
                  ? botonVender(preverVentaDeBanco(partida, pais, b.id) !== null, () =>
                      alVender(b.id),
                    )
                  : null,
                b.crisis ? null : botonSocio(b, () => socio.preparar(b.id)),
              ),
            ),
          ),
          el('td', {}, dolares(prestado(b) * nivelPrecios)),
          el(
            'td',
            { class: 'bancos__capital' },
            el('span', {}, parte(Math.round(capital * 10) / 10)),
            barraCapital(capital, banca.exigido, estado),
          ),
          el('td', {}, parte(b.morosidad * 100)),
          el(
            'td',
            { 'data-tono': gana < 0 ? 'mal' : undefined },
            economia.meses > 0 ? dineroConSigno(gana) : '—',
          ),
        );
        const { preparado } = socio;
        if (preparado?.banco === b.id && !b.crisis) {
          const panel = panelSocio(
            partida,
            b,
            preparado,
            socio.mover,
            socio.pintar,
            () => socio.preparar(null),
            decidir,
          );
          return [fila, el('tr', { class: 'bancos__preparado' }, el('td', { colspan: 5 }, panel))];
        }
        if (enVenta !== b.id) return [fila];
        const venta = ventaDeBanco(partida, b.id, () => alVender(null), decidir);
        return [fila, el('tr', { class: 'bancos__preparado' }, el('td', { colspan: 5 }, venta))];
      }),
    ),
  );
}

/** «Participar» en un banco, o «Dirigir» el que ya es del Estado. */
function botonSocio(b: Banco, alPulsar: () => void): HTMLElement {
  const boton = el(
    'button',
    { type: 'button', class: 'boton bancos__vender', 'data-socio': String(b.id) },
    t(`juego.bancos.socio.${b.publico !== undefined ? 'dirigir' : b.socio ? 'cambiar' : 'abrir'}`),
  );
  boton.addEventListener('click', alPulsar);
  return boton;
}

/** «Vender en bolsa»: solo si hay quien compre el banco. */
function botonVender(sePuede: boolean, alPulsar: () => void): HTMLElement {
  const boton = el(
    'button',
    { type: 'button', class: 'boton bancos__vender', disabled: !sePuede },
    t('juego.bancos.venta.titulo'),
  );
  if (!sePuede) boton.title = t('juego.bancos.venta.nadie');
  boton.addEventListener('click', alPulsar);
  return boton;
}

/** «Decidir»: abre la crisis de un banco. */
function botonDecidir(hecho: string, atender: (hecho: string) => void): HTMLElement {
  const boton = el(
    'button',
    { type: 'button', class: 'boton bancos__decidir' },
    t('juego.bancos.decidir'),
  );
  boton.addEventListener('click', () => atender(hecho));
  return boton;
}

const CLAVES = Object.keys(LIMITES_REGULACION) as ClaveRegulacion[];

/** Los mandos de la regulación y lo que cambiaría con ellos. */
function panelRegulacion(
  partida: Partida,
  banca: Banca,
  borrador: Partial<Regulacion>,
  alMover: (moviendo: boolean) => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const pais = partida.jugador.paisId;
  const sin = preverRegulacion(partida, pais, null);
  const consecuencias = el('div', { class: 'banco__panel moneda__consecuencias' });
  const probar = (): void => {
    for (const que of CLAVES) {
      if (borrador[que] === banca.regulacion[que]) delete borrador[que];
    }
    const cambios = CLAVES.filter((que) => borrador[que] !== undefined);
    const con = cambios.length > 0 ? preverRegulacion(partida, pais, borrador) : null;
    const pie: Node[] = [];
    if (!con) pie.push(nota(t('juego.bancos.probar')));
    else {
      const costes = cambios.map((que) =>
        costeDeRegular(que, borrador[que]! - banca.regulacion[que]),
      );
      const suma = (clave: 'popularidad' | 'confianza'): number =>
        costes.reduce((total, c) => total + c[clave], 0);
      const lineas = (['popularidad', 'confianza'] as const)
        .map((id) => [id, suma(id)] as const)
        .filter(([, n]) => Math.abs(n) >= 0.05);
      if (lineas.length > 0) {
        pie.push(
          el(
            'ul',
            { class: 'moneda__costes', 'aria-label': t('juego.moneda.coste') },
            ...lineas.map(([id, n]) =>
              el(
                'li',
                { 'data-tono': n > 0 ? 'bien' : 'mal' },
                el('span', {}, t(`juego.moneda.costes.${id}`)),
                el('strong', {}, conSigno(n)),
              ),
            ),
          ),
        );
      }
      const aplicar = el(
        'button',
        { type: 'button', class: 'boton boton--principal' },
        t('juego.bancos.aplicar'),
      );
      aplicar.addEventListener('click', () => {
        const pedidos = cambios.map((que) => ({ que, valor: borrador[que]! }));
        for (const { que } of pedidos) delete borrador[que];
        sonar('presupuestoAprobado');
        for (const pedido of pedidos) decidir({ tipo: 'regular', ...pedido });
      });
      pie.push(el('div', { class: 'banco__pie' }, aplicar));
    }
    consecuencias.replaceChildren(
      apartado(t('juego.bancos.prevision.titulo')),
      comparacion(sin, con),
      ...pie,
    );
  };
  const mandos = CLAVES.flatMap((que) => {
    const { minimo, maximo, paso } = LIMITES_REGULACION[que];
    const actual = banca.regulacion[que];
    const espera =
      impedimentoRegular(partida, pais, { que, valor: actual === maximo ? minimo : maximo }) ===
      'espera';
    const mando = crearDeslizador({
      etiqueta: t(`juego.bancos.regulacion.${que}.titulo`),
      ayuda: t(`juego.bancos.regulacion.${que}.ayuda`),
      min: minimo,
      max: maximo,
      paso,
      valor: borrador[que] ?? actual,
      formato: parte,
      alCambiar: (n) => {
        alMover(true);
        borrador[que] = ajustar(que, n);
        probar();
      },
      alSoltar: () => alMover(false),
    });
    mando.control.disabled = espera;
    mando.elemento.dataset.regula = que;
    return [
      mando.elemento,
      nota(
        espera
          ? t('juego.bancos.espera', { fecha: formatearFechaLarga(banca.desde[que]!) })
          : t(`juego.bancos.regulacion.${que}.nota`),
      ),
    ];
  });
  probar();
  return el(
    'div',
    { class: 'bancos__regulacion' },
    el('div', { class: 'banco__panel' }, apartado(t('juego.bancos.regulacion.titulo')), ...mandos),
    consecuencias,
  );
}

/** La pestaña entera. */
export function vistaBancos({ partida, decidir, atender }: OpcionesBancos): HTMLElement {
  const elemento = el('section', { class: 'banco bancos', 'aria-label': t('juego.bancos.titulo') });
  const borrador: Partial<Regulacion> = {};
  const publica: { parte?: number } = {};
  const acuerdo = borradorAcuerdo();
  const centro: { nivel?: number } = {};
  let enVenta: number | null = null;
  let socio: PreparadoSocio | null = null;
  let preparado: PreparadoFuera | null = null;
  let dibujados: number | null = null;
  let moviendo = false;
  let pendiente = false;

  const pintar = (otroPeriodo = false): void => {
    // (Con el mando en la mano no se rehace nada: se pone al día al soltarlo.)
    if (moviendo) {
      pendiente = true;
      return;
    }
    pendiente = false;
    const pais = partida.jugador.paisId;
    const { banca, economia, presupuesto } = partida.paises[pais] ?? {};
    if (!banca || !economia || !presupuesto) {
      elemento.replaceChildren(el('p', { class: 'economia__vacio' }, t('juego.economia.sinDatos')));
      return;
    }
    const { meses } = economia;
    const motivo =
      dibujados === null || otroPeriodo ? 'eleccion' : dibujados === meses ? null : 'mes';
    dibujados = meses;
    elemento.replaceChildren(
      cabecera(banca, economia),
      el(
        'div',
        { class: 'banco__panel' },
        apartado(t('juego.bancos.lista')),
        tablaBancos(
          partida,
          banca,
          economia,
          enVenta,
          (id) => {
            enVenta = id;
            socio = null;
            pintar();
          },
          {
            preparado: socio,
            preparar: (id) => {
              socio = id === null ? null : { banco: id };
              enVenta = null;
              pintar();
            },
            mover,
            pintar: () => pintar(),
          },
          decidir,
          atender,
        ),
      ),
      panelRegulacion(partida, banca, borrador, mover, decidir),
      panelAcuerdos(partida, banca, acuerdo, mover, () => pintar(), decidir),
      panelPublica(partida, banca, publica, mover, decidir),
      panelCentro(partida, banca, centro, () => pintar(), decidir),
      panelExterior(
        partida,
        banca,
        preparado,
        (nuevo) => {
          preparado = nuevo;
          pintar();
        },
        decidir,
      ),
      panelGarantia(partida, banca, decidir),
      graficosBancos(banca, meses, motivo, () => pintar(true)),
      nota(t('juego.bancos.efectos')),
    );
  };
  function mover(si: boolean): void {
    moviendo = si;
    if (!si && pendiente) pintar();
  }
  pintar();
  vistas.add({ elemento, pintar });
  return elemento;
}
