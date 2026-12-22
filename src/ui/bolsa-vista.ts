/**
 * Economía › Bolsa (tarea f28-t3): el índice del país, lo que el Estado tiene invertido y las bolsas de los
 * demás países, para comprar y vender acciones viendo antes lo que cuesta y lo que mueve. Lo aplica el
 * motor (src/sim/bolsa.ts e inversion.ts).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, enteros, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import { cambioDe, excesoDe, puntosDe, riesgoDeDesplome, valorDe, type Bolsa } from '../sim/bolsa';
import { compraMaxima, preverInversion, totalInvertido, valorInvertido } from '../sim/inversion';
import type { Partida } from '../sim/partida';
import type { AccionBanca } from '../sim/politica-bancaria';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { apartadoEvolucion } from './evolucion';
import { conSigno, nombrePais } from './hechos-vista';
import './estilos/banco-central.css';
import './estilos/moneda.css';
import './estilos/bancos.css';

export interface OpcionesBolsa {
  partida: Partida;
  /** Manda al motor lo que se decide. */
  decidir: (accion: AccionBanca) => void;
  /** Abre la ventana de un desplome. */
  atender?: (hecho: string) => void;
}

const vistas = new Set<{ elemento: HTMLElement; pintar: () => void }>();

/** Pone al día la pestaña si está a la vista (cada mes y al decidir algo). */
export function refrescarBolsa(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.pintar();
    else vistas.delete(vista);
  }
}

/** Las bolsas más grandes que se enseñan siempre, y los pasos del mando. */
const MAYORES = 8;
const PASOS = 20;
const c = 'juego.bolsa';

interface Preparado {
  pais: string;
  que: 'comprar' | 'vender';
  pasos: number;
}

const porCiento = (n: number): string => `${conSigno(Math.round(1000 * n) / 10)} %`;
/** Un cambio de dinero, con su signo: «+21 M$». */
const cambioDinero = (n: number): string => `${n > 0 ? '+' : ''}${dineroConSigno(n)}`;
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
const ficha = (nombre: string, valor: string, detalle: string, tono?: string): HTMLElement =>
  el(
    'div',
    { class: 'fichas__dato', 'data-tono': tono },
    el('dt', {}, nombre),
    el('dd', {}, el('strong', {}, valor), el('span', {}, detalle)),
  );
const boton = (texto: string, alPulsar: () => void, clase = 'boton'): HTMLButtonElement => {
  const b = el('button', { type: 'button', class: clase }, texto);
  b.addEventListener('click', alPulsar);
  return b;
};

/** El índice del país, lo que vale su bolsa y lo que tiene el Estado. */
function cabecera(partida: Partida, propio: PaisConDatos): HTMLElement {
  const { bolsa, economia, banca } = propio;
  const { valor, pagado } = totalInvertido(partida, partida.jugador.paisId);
  const invertido = ficha(
    t(`${c}.invertido`),
    dolares(valor),
    valor > 0
      ? t(`${c}.invertidoNota`, { cambio: cambioDinero(valor - pagado) })
      : t(`${c}.sinInvertir`),
    valor > 0 && valor < pagado ? 'mal' : undefined,
  );
  if (!bolsa) return el('dl', { class: 'fichas banco__fichas bancos__fichas' }, invertido);
  const anio = cambioDe(bolsa, 12);
  const riesgo = 100 * riesgoDeDesplome(bolsa, economia, banca);
  const cara = Math.round(100 * (Math.exp(excesoDe(bolsa, economia, banca)) - 1));
  return el(
    'dl',
    { class: 'fichas banco__fichas bancos__fichas' },
    ficha(
      t(`${c}.indice`),
      t(`${c}.puntos`, { n: enteros(puntosDe(bolsa)) }),
      t(`${c}.enUnMes`, { n: porCiento(cambioDe(bolsa, 1)) }),
    ),
    ficha(
      t(`${c}.enUnAnio`),
      porCiento(anio),
      t(`${c}.enUnAnioNota`),
      anio < -0.1 ? 'mal' : undefined,
    ),
    ficha(
      t(`${c}.valor`),
      dolares(valorDe(bolsa)),
      t(`${c}.${cara > 3 ? 'cara' : cara < -3 ? 'barata' : 'enSuPrecio'}`, { n: Math.abs(cara) }),
    ),
    ficha(
      t(`${c}.riesgo`),
      bolsa.caida
        ? t(`${c}.cayendo`)
        : riesgo < 1
          ? t('juego.bancos.menosDeUno')
          : `${Math.round(riesgo)} %`,
      t(`${c}.${bolsa.caida ? 'cayendoNota' : 'riesgoNota'}`),
      bolsa.caida || riesgo >= 10 ? 'mal' : undefined,
    ),
    invertido,
  );
}

/** El desplome por decidir y las medidas en vigor. */
function avisos(bolsa: Bolsa | undefined, fecha: string, atender?: (id: string) => void): Hijo[] {
  if (!bolsa) return [];
  const crisis = bolsa.crisis;
  return [
    crisis && atender
      ? el(
          'div',
          { class: 'banco__panel bolsa__desplome' },
          el('strong', {}, t(`${c}.desplome`)),
          boton(t('juego.bancos.decidir'), () => atender(crisis), 'boton bancos__decidir'),
        )
      : null,
    ...Object.entries(bolsa.medidas ?? {})
      .filter(([, hasta]) => hasta > fecha)
      .map(([medida, hasta]) =>
        nota(t(`${c}.medidas.${medida}`, { fecha: formatearFechaLarga(hasta) })),
      ),
  ];
}

/** Comprar o vender acciones de un país: el mando, lo que pasaría y el botón de aprobar. */
function preparar(
  partida: Partida,
  preparado: Preparado,
  cerrar: () => void,
  decidir: (accion: AccionBanca) => void,
): Hijo[] {
  const { paisId } = partida.jugador;
  const { pais, que } = preparado;
  const compra = que === 'comprar';
  const maximo = compra
    ? compraMaxima(partida, paisId, pais)
    : valorInvertido(partida, paisId, pais);
  const cancelar = boton(t('juego.bancos.exterior.cancelar'), cerrar);
  if (maximo <= 0) return [nota(t('juego.bancos.exterior.nada')), cancelar];
  const dinero = (): number => ((compra ? 1 : -1) * maximo * preparado.pasos) / PASOS;
  const resultado = el('p', { class: 'banco__nota', 'aria-live': 'polite' });
  const pintar = (): void => {
    const p = preverInversion(partida, paisId, pais, dinero());
    if (!p) {
      resultado.textContent = '';
      return;
    }
    const { tesoreria } = partida.paises[paisId]!;
    resultado.textContent = t(
      `${c}.${compra ? 'comprarTexto' : p.gana >= 0 ? 'venderGana' : 'venderPierde'}`,
      {
        mueve: porcentaje(100 * Math.abs(p.mueve)),
        dividendo: dolares(p.dividendo),
        recibe: dolares(p.dinero),
        cambio: dolares(Math.abs(p.gana)),
        popularidad: conSigno(p.popularidad),
        tesoreria: dineroConSigno(tesoreria + (compra ? -p.dinero : p.dinero)),
      },
    );
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.${compra ? 'cuantoComprar' : 'cuantoVender'}`),
    min: 1,
    max: PASOS,
    valor: preparado.pasos,
    formato: (n) => dolares((maximo * n) / PASOS),
    alCambiar: (n) => {
      preparado.pasos = n;
      pintar();
    },
  });
  pintar();
  return [
    mando.elemento,
    resultado,
    el(
      'div',
      { class: 'banco__pie' },
      boton(
        t(`${c}.${compra ? 'comprarAprobar' : 'venderAprobar'}`),
        () => {
          sonar('presupuestoAprobado');
          const accion = { tipo: 'invertir', pais, dinero: dinero() } as const;
          cerrar();
          decidir(accion);
        },
        'boton boton--principal',
      ),
      cancelar,
    ),
  ];
}

/** Las bolsas en las que se puede invertir: la propia, donde ya hay dinero, las mayores y la elegida. */
function tablaBolsas(
  partida: Partida,
  elegido: string,
  preparado: Preparado | null,
  alElegir: (pais: string) => void,
  alPreparar: (nuevo: Preparado | null) => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const { paisId } = partida.jugador;
  const { cartera = {} } = partida.paises[paisId]!;
  const conBolsa = Object.keys(partida.paises).filter((id) => partida.paises[id]!.bolsa);
  const mayores = [...conBolsa]
    .sort((a, b) => valorDe(partida.paises[b]!.bolsa!) - valorDe(partida.paises[a]!.bolsa!))
    .slice(0, MAYORES);
  const visibles = [...new Set([paisId, ...Object.keys(cartera), elegido, ...mayores])].filter(
    (id) => partida.paises[id]?.bolsa,
  );
  const filas = visibles.flatMap((id) => {
    const bolsa = partida.paises[id]!.bolsa!;
    const anio = cambioDe(bolsa, 12);
    const tiene = valorInvertido(partida, paisId, id);
    const gana = tiene - (cartera[id]?.pagado ?? 0);
    const abrir = (que: Preparado['que']) => (): void => alPreparar({ pais: id, que, pasos: 5 });
    const comprar = boton(t(`${c}.comprar`), abrir('comprar'));
    comprar.dataset.accion = 'comprar';
    comprar.disabled = compraMaxima(partida, paisId, id) <= 0;
    if (comprar.disabled) comprar.title = t(`${c}.tope`);
    const vender = tiene > 0 ? boton(t(`${c}.vender`), abrir('vender')) : null;
    if (vender) vender.dataset.accion = 'vender';
    const fila = el(
      'tr',
      { 'data-pais': id },
      el(
        'th',
        { scope: 'row' },
        el('span', { class: 'bancos__nombre' }, nombrePais(id)),
        el('span', { class: 'bolsa__valor' }, t(`${c}.puntos`, { n: enteros(puntosDe(bolsa)) })),
      ),
      el('td', { 'data-tono': anio < 0 ? 'mal' : 'bien' }, porCiento(anio)),
      el(
        'td',
        {},
        tiene > 0 ? dolares(tiene) : '—',
        tiene > 0
          ? el('small', { 'data-tono': gana < 0 ? 'mal' : 'bien' }, cambioDinero(gana))
          : null,
      ),
      el('td', { class: 'bancos__acciones' }, comprar, vender),
    );
    if (preparado?.pais !== id) return [fila];
    const dentro = preparar(partida, preparado, () => alPreparar(null), decidir);
    return [fila, el('tr', { class: 'bancos__preparado' }, el('td', { colspan: 4 }, ...dentro))];
  });
  const otros = conBolsa
    .filter((id) => !visibles.includes(id) || id === elegido)
    .map((id) => [nombrePais(id), id] as const)
    .sort((a, b) => a[0].localeCompare(b[0], 'es'));
  const selector = el(
    'select',
    { 'aria-label': t(`${c}.otro`) },
    el('option', { value: '' }, t(`${c}.otro`)),
    ...otros.map(([nombre, id]) => el('option', { value: id, selected: id === elegido }, nombre)),
  );
  selector.addEventListener('change', () => alElegir(selector.value));
  const cabeza = (['pais', 'anio', 'estado', 'acciones'] as const).map((id) =>
    el('th', { scope: 'col' }, t(`${c}.tabla.${id}`)),
  );
  return el(
    'div',
    { class: 'banco__panel bancos__exterior' },
    el('h3', { class: 'panel-pais__apartado' }, t(`${c}.invertir`)),
    nota(t(`${c}.invertirNota`)),
    el(
      'table',
      { class: 'banco__tabla' },
      el('thead', {}, el('tr', {}, ...cabeza)),
      el('tbody', {}, ...filas),
    ),
    el('div', { class: 'bolsa__otro' }, selector),
  );
}

/** El conjunto de las bolsas del mundo, mes a mes (cada una pesa lo que valía en 2010). */
function indiceMundial(partida: Partida): number[] {
  const bolsas = Object.values(partida.paises).flatMap(({ bolsa }) => (bolsa ? [bolsa] : []));
  const total = bolsas.reduce((suma, b) => suma + b.valor2010, 0);
  const meses = Math.min(...bolsas.map((b) => b.serie.length));
  if (!(total > 0) || !Number.isFinite(meses)) return [];
  return Array.from(
    { length: meses },
    (_, i) =>
      bolsas.reduce((s, b) => s + b.valor2010 * b.serie[b.serie.length - meses + i]!, 0) / total,
  );
}

/** La pestaña entera. */
export function vistaBolsa({ partida, decidir, atender }: OpcionesBolsa): HTMLElement {
  const elemento = el('section', { class: 'banco bancos bolsa', 'aria-label': t(`${c}.titulo`) });
  let preparado: Preparado | null = null;
  let elegido = '';
  let dibujados: number | null = null;

  const pintar = (otroPeriodo = false): void => {
    const pais = partida.jugador.paisId;
    const propio = partida.paises[pais];
    if (!propio?.economia || !propio.presupuesto) {
      elemento.replaceChildren(el('p', { class: 'economia__vacio' }, t('juego.economia.sinDatos')));
      return;
    }
    const { bolsa } = propio;
    const { meses } = propio.economia;
    const motivo =
      dibujados === null || otroPeriodo ? 'eleccion' : dibujados === meses ? null : 'mes';
    dibujados = meses;
    const mundo = indiceMundial(partida);
    const formatoY = (n: number): string => enteros(n);
    elemento.replaceChildren(
      ...([
        cabecera(partida, propio as PaisConDatos),
        bolsa ? null : nota(t(`${c}.sinBolsa`, { pais: nombrePais(pais) })),
        ...avisos(bolsa, partida.fecha, atender),
        apartadoEvolucion(t('juego.bancos.evolucion.titulo'), meses, motivo, () => pintar(true), [
          ...(bolsa
            ? [
                {
                  icono: 'bolsa' as const,
                  titulo: t(`${c}.graficos.propia`, { pais: nombrePais(pais) }),
                  unidad: t(`${c}.graficos.unidad`),
                  serie: bolsa.serie,
                  opciones: { aireMinimo: 60, formatoY },
                },
              ]
            : []),
          {
            icono: 'mundo',
            titulo: t(`${c}.graficos.mundo`),
            unidad: t(`${c}.graficos.unidad`),
            serie: mundo,
            opciones: { aireMinimo: 60, formatoY },
          },
        ]),
        tablaBolsas(
          partida,
          elegido,
          preparado,
          (id) => {
            elegido = id;
            pintar();
          },
          (nuevo) => {
            preparado = nuevo;
            pintar();
          },
          decidir,
        ),
        nota(t(`${c}.efectos`)),
      ].filter((hijo) => hijo !== null && hijo !== undefined) as Node[]),
    );
  };
  pintar();
  vistas.add({ elemento, pintar });
  return elemento;
}
