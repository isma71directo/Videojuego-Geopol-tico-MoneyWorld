/**
 * Economía › Moneda (tarea f27-t2): cuánto vale la moneda, si es cara para lo que dice el mercado,
 * las reservas que quedan y lo que puede decidir el Gobierno. Se elige a la izquierda; a la derecha
 * sale lo que cambiaría en un año y lo que cuesta, antes de aplicarlo. Lo aplica el motor
 * (src/sim/politica-cambiaria.ts).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, porcentaje, puntosConSigno } from '../compartido/formato';
import { t } from '../i18n';
import { bancoDelPais } from '../sim/banco-central';
import config from '../sim/config/moneda.json';
import {
  ANCLAS,
  controlesDe,
  desalineacion,
  mesesDeReservas,
  NIVELES_CONTROLES,
  type Ancla,
  type Moneda,
} from '../sim/moneda';
import type { EstadoPais, Partida } from '../sim/partida';
import {
  costeDe,
  impedimento,
  limitesDeReservas,
  MESES_MONEDA,
  preverDecision,
  type AccionMoneda,
  type Impedimento,
} from '../sim/politica-cambiaria';
import type { MesPrevisto } from '../sim/prevision';
import type { AccionUnion, ModoSalida } from '../sim/salida-union';
import { crearDeslizador, type Deslizador } from './componentes/deslizador';
import type { DecisionPendiente } from './cuadro-mando';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { conSigno } from './hechos-vista';
import {
  cambioDeValor,
  codigoDelBanco,
  nombreMoneda,
  simboloDibujado,
  textoCambio,
} from './nombres-moneda';
import { girarMoneda, monedaDibujada } from './componentes/moneda-dibujada';
import { graficosMoneda } from './moneda-graficos';
import { panelSalida } from './salida-vista';
import './estilos/banco-central.css';
import './estilos/moneda.css';

export interface OpcionesMoneda {
  partida: Partida;
  /** Manda al motor lo que se decide. */
  decidir: (accion: AccionMoneda | AccionUnion) => void;
}

const vistas = new Set<{ elemento: HTMLElement; pintar: () => void }>();

/** Pone al día la pestaña si está a la vista (cada mes y al decidir algo). */
export function refrescarMoneda(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.pintar();
    else vistas.delete(vista);
  }
}

/** «marzo de 2011». */
const formatearMes = (fecha: string): string => formatearFechaLarga(fecha).replace(/^\S+ de /, '');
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
/** Un logaritmo, en tanto por ciento («un 12 %»). */
const enPorcentaje = (valor: number): string => parte(Math.abs(Math.exp(valor) - 1) * 100);
const nombreRegimen = ({ ancla }: Pick<Moneda, 'ancla'>): string =>
  ancla
    ? t('juego.moneda.fija', { ancla: t(`juego.moneda.anclas.${ancla}`) })
    : t('juego.moneda.flotante');

/** Hasta cuándo se mira si las reservas alcanzan. */
const MESES_AVISO = 36;

/** Un cambio de valor que se nota de un vistazo. */
const SALTO = 0.03;
/** Menos de un 1 % arriba o abajo no se nota. */
const POCO = 0.01;

/** Frente al mercado: «12 % más cara», y lo que supone. */
function fichaMercado(moneda: Moneda): HTMLElement {
  const cara = desalineacion(moneda);
  const flota = moneda.regimen === 'flotante';
  const como = Math.abs(cara) < POCO ? 'enSuSitio' : cara > 0 ? 'cara' : 'barata';
  return ficha(
    t('juego.moneda.mercado'),
    t(`juego.moneda.${como}`, { n: enPorcentaje(cara) }),
    t(`juego.moneda.${flota ? 'flota' : como}Nota`),
    !flota && como === 'cara' ? 'mal' : undefined,
  );
}

function fichaReal(real: number): HTMLElement {
  const sube = Math.round((Math.exp(real) - 1) * 1000) / 10;
  return ficha(
    t('juego.moneda.competitividad'),
    sube === 0 ? t('juego.moneda.realIgual') : `${conSigno(sube)} %`,
    t('juego.moneda.competitividadNota'),
  );
}

function cabecera(
  partida: Partida,
  banco: string,
  moneda: Moneda,
  real: number,
  dibujo: SVGSVGElement,
): HTMLElement {
  const monedas = partida.monedas!;
  const codigo = codigoDelBanco(banco);
  const enUnAnio = cambioDeValor(monedas, banco, 12);
  const cambio = enUnAnio ?? cambioDeValor(monedas, banco) ?? 0;
  const meses = mesesDeReservas(partida, banco);
  const flujo =
    Math.abs(moneda.flujo) >= 1e6
      ? ` · ${t('juego.moneda.flujo', { n: dineroConSigno(moneda.flujo) })}`
      : '';
  return el(
    'div',
    { class: 'banco__cabecera' },
    el(
      'div',
      { class: 'banco__tipo' },
      dibujo,
      el('p', { class: 'banco__nombre' }, nombreMoneda(codigo)),
      el('strong', { class: 'moneda__cambio' }, textoCambio(monedas, banco)),
      el(
        'p',
        { class: 'banco__ultimo' },
        t(enUnAnio === null ? 'juego.moneda.desde2010' : 'juego.moneda.unAnio', {
          n: `${conSigno(cambio * 100)} %`,
        }),
      ),
    ),
    el(
      'dl',
      { class: 'fichas banco__fichas' },
      ficha(
        t('juego.moneda.regimen'),
        nombreRegimen(moneda),
        t(`juego.moneda.${moneda.ancla ? 'regimenFija' : 'regimenFlotante'}`),
      ),
      fichaMercado(moneda),
      ficha(
        t('juego.moneda.reservas'),
        dolares(moneda.reservas),
        t('juego.moneda.meses', { n: unDecimal.format(meses) }) + flujo,
        meses < config.reservasMes.mesesPanico && moneda.ancla ? 'mal' : undefined,
      ),
      fichaReal(real),
    ),
  );
}

// ── Lo que cambiaría ──

type Fila = [string, (m: MesPrevisto) => number, 'dinero' | 'importe' | 'puntos', boolean | null];
const FILAS: readonly Fila[] = [
  ['exportaciones', (m) => m.exportaciones, 'dinero', true],
  ['importaciones', (m) => m.importaciones, 'dinero', null],
  ['inflacion', (m) => m.inflacion * 100, 'puntos', false],
  ['paro', (m) => m.paro * 100, 'puntos', false],
  ['pib', (m) => m.pib, 'dinero', true],
  ['deuda', (m) => m.deuda, 'dinero', false],
  ['reservas', (m) => m.moneda?.reservas ?? 0, 'importe', true],
];

/** La comparación dentro de un año. El dinero cambia en % (las reservas, en dólares). */
function comparacion(sin: readonly MesPrevisto[], con: readonly MesPrevisto[] | null): HTMLElement {
  const a = sin[MESES_MONEDA]!;
  const b = con?.[MESES_MONEDA] ?? null;
  const cabeza = (['medida', 'sin', 'con', 'cambia'] as const).map((c) =>
    el('th', { scope: 'col' }, t(`juego.moneda.tabla.${c}`)),
  );
  return el(
    'table',
    { class: 'banco__tabla' },
    el('thead', {}, el('tr', {}, ...cabeza)),
    el(
      'tbody',
      {},
      ...FILAS.map(([id, valor, clase, masEsMejor]) => {
        const texto = (m: MesPrevisto): string =>
          clase === 'puntos' ? porcentaje(valor(m)) : dolares(valor(m));
        const antes = valor(a);
        const bruto = !b
          ? 0
          : clase === 'dinero'
            ? antes > 0
              ? (valor(b) / antes - 1) * 100
              : 0
            : valor(b) - antes;
        // (Menos de diez millones de dólares no es una diferencia.)
        const paso = clase === 'importe' ? 1e7 : 0.1;
        const cambio = Math.round(bruto / paso) * paso || 0;
        const tono =
          cambio === 0 || masEsMejor === null
            ? 'igual'
            : cambio > 0 === masEsMejor
              ? 'bien'
              : 'mal';
        const diferencia =
          cambio === 0
            ? '='
            : clase === 'dinero'
              ? `${conSigno(cambio)} %`
              : clase === 'importe'
                ? dineroConSigno(cambio)
                : puntosConSigno(cambio);
        return el(
          'tr',
          { 'data-medida': id },
          el('th', { scope: 'row' }, t(`juego.moneda.tabla.${id}`)),
          el('td', {}, texto(a)),
          el('td', {}, b ? texto(b) : '—'),
          el('td', { 'data-tono': tono }, b ? diferencia : ''),
        );
      }),
    ),
  );
}

/** El mes en el que la moneda caería, si se prevé. */
const caidaPrevista = (meses: readonly MesPrevisto[]): string | null =>
  meses[0]?.moneda?.regimen === 'fija'
    ? (meses.find((m) => m.moneda?.regimen === 'flotante')?.fecha ?? null)
    : null;

/** Lo que cuesta al momento: «Popularidad −3,4 · Credibilidad −7». */
function costeInmediato(moneda: Moneda, accion: AccionMoneda): HTMLElement {
  const { popularidad, confianza, credibilidad } = costeDe(moneda, accion);
  const costes = (
    [
      ['popularidad', popularidad],
      ['confianza', confianza],
      ['credibilidad', credibilidad * 100],
    ] as const
  ).filter(([, n]) => Math.abs(n) >= 0.05);
  if (!costes.length) return nota(t('juego.moneda.sinCoste'));
  return el(
    'ul',
    { class: 'moneda__costes', 'aria-label': t('juego.moneda.coste') },
    ...costes.map(([id, n]) =>
      el(
        'li',
        { 'data-tono': n > 0 ? 'bien' : 'mal' },
        el('span', {}, t(`juego.moneda.costes.${id}`)),
        el('strong', {}, conSigno(n)),
      ),
    ),
  );
}

/** Lo que dice el botón de aplicar. */
export function textoDeLaAccion(accion: AccionMoneda): string {
  switch (accion.tipo) {
    case 'mover':
      return accion.cambio === 0
        ? t('juego.moneda.sinCambio')
        : t(accion.cambio < 0 ? 'juego.moneda.devaluar' : 'juego.moneda.revaluar', {
            n: parte(Math.abs(accion.cambio) * 100),
          });
    case 'regimen':
      return accion.ancla
        ? t('juego.moneda.aplicar.fija', { ancla: t(`juego.moneda.anclas.${accion.ancla}`) })
        : t('juego.moneda.aplicar.flotante');
    case 'reservas':
      return accion.importe === 0
        ? t('juego.moneda.sinCambio')
        : t(accion.importe < 0 ? 'juego.moneda.vender' : 'juego.moneda.comprar', {
            n: dolares(Math.abs(accion.importe)),
          });
    case 'controles':
      return t(`juego.moneda.aplicar.controles.${accion.nivel}`);
  }
}

function textoImpedimento(moneda: Moneda, accion: AccionMoneda, por: Impedimento): string {
  const desde =
    accion.tipo === 'regimen' || accion.tipo === 'mover' || accion.tipo === 'controles'
      ? moneda.desde[accion.tipo]
      : undefined;
  return t(`juego.moneda.impedimentos.${por}`, {
    fecha: desde ? formatearFechaLarga(desde) : '',
    n: config.decisiones.regimen.mesesDeReservas,
  });
}

// ── Las decisiones ──

/** Lo que se está probando. Se conserva aunque el mes cambie lo que hay en la pantalla. */
interface Borrador {
  accion: AccionMoneda | null;
}

const esNula = (accion: AccionMoneda): boolean =>
  (accion.tipo === 'mover' && accion.cambio === 0) ||
  (accion.tipo === 'reservas' && accion.importe === 0);

function panelDecisiones(
  partida: Partida,
  moneda: Moneda,
  borrador: Borrador,
  alMover: (moviendo: boolean) => void,
  sin: readonly MesPrevisto[],
  decidir: (accion: AccionMoneda) => void,
): HTMLElement {
  const pais = partida.jugador.paisId;
  const consecuencias = el('div', { class: 'banco__panel moneda__consecuencias' });
  // (En una pantalla estrecha, las consecuencias salen debajo de lo que se prueba: moneda.css.)
  const panel = el('div', { class: 'moneda__decisiones' });
  const opciones: { accion: AccionMoneda; boton: HTMLButtonElement }[] = [];
  let mando: Deslizador | null = null;
  const notaControles = nota('');

  const probar = (accion: AccionMoneda | null): void => {
    borrador.accion = accion && !esNula(accion) ? accion : null;
    const elegida = borrador.accion;
    panel.dataset.prueba = elegida?.tipo ?? '';
    for (const o of opciones) {
      const esta = JSON.stringify(o.accion) === JSON.stringify(elegida);
      o.boton.setAttribute('aria-pressed', String(esta));
    }
    // (Al elegir otra cosa, el mando vuelve a su sitio: se prueba una decisión cada vez.)
    if (elegida?.tipo !== 'mover' && elegida?.tipo !== 'reservas') mando?.ponerValor(0);
    const nivel = elegida?.tipo === 'controles' ? elegida.nivel : moneda.controles;
    const { inversion, consumo } = controlesDe(nivel);
    notaControles.textContent = t(`juego.moneda.nivelesNota.${nivel}`, {
      inversion: parte((1 - inversion) * 100),
      consumo: parte((1 - consumo) * 100),
    });
    const por = elegida ? impedimento(partida, pais, elegida) : null;
    const con = elegida && !por ? preverDecision(partida, pais, elegida, MESES_AVISO) : null;
    const cae = con && caidaPrevista(con);
    const pie: Hijo[] = [];
    if (!elegida) pie.push(nota(t('juego.moneda.probar')));
    else if (por) pie.push(nota(textoImpedimento(moneda, elegida, por)));
    else {
      pie.push(
        el('h4', { class: 'moneda__subtitulo' }, t('juego.moneda.coste')),
        costeInmediato(moneda, elegida),
      );
      const aplicar = el(
        'button',
        { type: 'button', class: 'boton boton--principal' },
        textoDeLaAccion(elegida),
      );
      aplicar.addEventListener('click', () => {
        borrador.accion = null;
        sonar(
          elegida.tipo !== 'mover'
            ? 'presupuestoAprobado'
            : elegida.cambio < 0
              ? 'monedaBaja'
              : 'monedaSube',
        );
        decidir(elegida);
      });
      pie.push(el('div', { class: 'banco__pie' }, aplicar));
    }
    consecuencias.replaceChildren(
      apartado(t('juego.moneda.prevision')),
      comparacion(sin, con),
      ...(cae
        ? [
            el(
              'p',
              { class: 'moneda__aviso', role: 'status' },
              t('juego.moneda.caeria', { fecha: formatearMes(cae) }),
            ),
          ]
        : []),
      ...(pie as Node[]),
    );
  };

  /** Un botón de una lista de opciones: el de ahora está marcado y no se puede elegir. */
  const opcion = (accion: AccionMoneda, texto: string, actual: boolean): HTMLElement => {
    const b = el(
      'button',
      {
        type: 'button',
        class: 'boton banco__opcion',
        'aria-pressed': 'false',
        'aria-current': actual ? 'true' : undefined,
        disabled: actual,
      },
      texto,
    );
    b.addEventListener('click', () => {
      sonar('pestana');
      const yaEsta = JSON.stringify(borrador.accion) === JSON.stringify(accion);
      probar(yaEsta ? null : accion);
    });
    opciones.push({ accion, boton: b });
    return b;
  };
  const lista = (nombre: string, ...botones: HTMLElement[]): HTMLElement =>
    el('div', { class: 'banco__opciones', role: 'group', 'aria-label': nombre }, ...botones);

  // El régimen.
  const regimenes: (Ancla | null)[] = [null, ...ANCLAS.filter((a) => a !== pais)];
  const regimen: Hijo[] =
    pais === 'USA'
      ? [nota(t('juego.moneda.impedimentos.ancla'))]
      : [
          lista(
            t('juego.moneda.regimen'),
            ...regimenes.map((ancla) =>
              opcion(
                { tipo: 'regimen', ancla },
                ancla === moneda.ancla
                  ? nombreRegimen({ ancla })
                  : t(`juego.moneda.opcionesRegimen.${ancla ?? 'flotante'}`),
                ancla === moneda.ancla,
              ),
            ),
          ),
        ];

  // El valor (una fija) o las reservas (una que flota).
  const enCurso = borrador.accion;
  const fija = moneda.regimen === 'fija';
  let valor: Hijo[];
  if (fija) {
    const { minimo, maximo } = config.decisiones.mover;
    const por = impedimento(partida, pais, { tipo: 'mover', cambio: -0.01 });
    mando = crearDeslizador({
      etiqueta: t('juego.moneda.valorMando'),
      min: minimo * 100,
      max: maximo * 100,
      paso: 1,
      valor: enCurso?.tipo === 'mover' ? enCurso.cambio * 100 : 0,
      formato: (n) => textoDeLaAccion({ tipo: 'mover', cambio: n / 100 }),
      alCambiar: (n) => {
        alMover(true);
        probar({ tipo: 'mover', cambio: n / 100 });
      },
      alSoltar: () => alMover(false),
    });
    mando.control.disabled = por === 'espera';
    valor = [
      apartado(t('juego.moneda.valor')),
      mando.elemento,
      nota(
        por === 'espera'
          ? textoImpedimento(moneda, { tipo: 'mover', cambio: -0.01 }, por)
          : t('juego.moneda.valorNota'),
      ),
    ];
  } else {
    const { comprar, vender } = limitesDeReservas(partida, pais);
    const tope = Math.max(comprar, vender);
    const importe = (n: number): number => (n / 100) * (n < 0 ? vender : comprar);
    mando = crearDeslizador({
      etiqueta: t('juego.moneda.reservasMando'),
      min: vender > 0 ? -100 : 0,
      max: comprar > 0 ? 100 : 0,
      paso: 10,
      valor:
        enCurso?.tipo === 'reservas' && tope > 0
          ? (enCurso.importe / (enCurso.importe < 0 ? vender : comprar || 1)) * 100
          : 0,
      formato: (n) => textoDeLaAccion({ tipo: 'reservas', importe: importe(n) }),
      alCambiar: (n) => {
        alMover(true);
        probar({ tipo: 'reservas', importe: importe(n) });
      },
      alSoltar: () => alMover(false),
    });
    mando.control.disabled = tope <= 0;
    valor = [
      apartado(t('juego.moneda.reservas')),
      mando.elemento,
      nota(t(tope > 0 ? 'juego.moneda.reservasNota' : 'juego.moneda.impedimentos.tope')),
    ];
  }

  // La salida de dinero.
  const controles: Hijo[] = [
    apartado(t('juego.moneda.controles')),
    lista(
      t('juego.moneda.controles'),
      ...NIVELES_CONTROLES.map((nivel) =>
        opcion(
          { tipo: 'controles', nivel },
          t(`juego.moneda.niveles.${nivel}`),
          nivel === moneda.controles,
        ),
      ),
    ),
    notaControles,
  ];
  const bloque = (cual: string, ...hijos: Hijo[]): HTMLElement =>
    el('div', { class: 'banco__panel', 'data-bloque': cual }, ...hijos);
  panel.replaceChildren(
    bloque('regimen', apartado(t('juego.moneda.regimen')), ...regimen),
    bloque('valor', ...valor),
    bloque('controles', ...controles),
    consecuencias,
  );
  probar(borrador.accion);
  return panel;
}

/** Cuándo se agotarán las reservas, si no se hace nada. */
function avisoReservas(sin: readonly MesPrevisto[]): HTMLElement | null {
  const fecha = caidaPrevista(sin);
  if (!fecha) return null;
  return el(
    'p',
    { class: 'moneda__aviso', role: 'status' },
    t('juego.moneda.agotar', { fecha: formatearMes(fecha) }),
  );
}

/** La pestaña entera. */
export function vistaMoneda({ partida, decidir }: OpcionesMoneda): HTMLElement {
  const elemento = el('section', { class: 'banco moneda', 'aria-label': t('juego.moneda.titulo') });
  const borrador: Borrador = { accion: null };
  const salida: { modo: ModoSalida | null } = { modo: null };
  let dibujo = monedaDibujada('');
  let antes: { banco: string; valor: number; meses: number } | null = null;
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
    const estado: EstadoPais | undefined = partida.paises[pais];
    const banco = bancoDelPais(pais, partida);
    const moneda = partida.monedas?.[banco];
    if (!estado?.economia || !estado.presupuesto || !moneda) {
      elemento.replaceChildren(el('p', { class: 'economia__vacio' }, t('juego.economia.sinDatos')));
      return;
    }
    const sin = banco === pais ? preverDecision(partida, pais, null, MESES_AVISO) : [];
    const simbolo = simboloDibujado(codigoDelBanco(banco));
    if (dibujo.dataset.simbolo !== simbolo) dibujo = monedaDibujada(simbolo);
    // (Los gráficos se dibujan enteros al abrir; con un mes nuevo, solo el último tramo; y si no
    // hay nada nuevo que dibujar, se quedan quietos.)
    const { meses } = estado.economia;
    const motivo = !antes || otroPeriodo ? 'eleccion' : antes.meses === meses ? null : 'mes';
    const aviso = avisoReservas(sin);
    elemento.replaceChildren(
      cabecera(partida, banco, moneda, estado.economia.exterior?.real ?? 0, dibujo),
      ...(aviso ? [aviso] : []),
      banco === pais
        ? panelDecisiones(partida, moneda, borrador, mover, sin, decidir)
        : panelSalida(partida, pais, salida, decidir),
      graficosMoneda(partida, banco, motivo, () => pintar(true)),
      nota(t('juego.moneda.efectos')),
    );
    // La moneda gira al estrenarla o cuando su valor cambia de golpe.
    if (antes && antes.banco !== banco) girarMoneda(dibujo, 2);
    else if (antes && Math.abs(moneda.valor - antes.valor) > SALTO) girarMoneda(dibujo);
    antes = { banco, valor: moneda.valor, meses };
  };
  function mover(si: boolean): void {
    moviendo = si;
    if (!si && pendiente) pintar();
  }
  pintar();
  vistas.add({ elemento, pintar });
  return elemento;
}

/** Lo que está en marcha y aún no vale, para el lateral del despacho (tarea f27-t3). */
export function pendientesDeLaMoneda(partida: Partida): DecisionPendiente[] {
  const { paisId } = partida.jugador;
  const salida = partida.salidas?.[paisId];
  if (!salida || salida.fase === 'espera') return [];
  const moneda = nombreMoneda(codigoDelBanco(bancoDelPais(paisId, partida)));
  return [{ desde: salida.fecha, texto: t(`juego.moneda.pendientes.${salida.fase}`, { moneda }) }];
}
