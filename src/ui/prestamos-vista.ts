/**
 * Deuda y Tesoro › Préstamos para invertir (tarea f32-t1): se elige para qué y cuánto, se compara lo que
 * cuesta con lo que puede dar cada resultado, y se ve cómo van los que ya se han pedido. Lo aplica el
 * motor (src/sim/proyectos.ts).
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import config from '../sim/config/proyectos.json';
import type { ResultadoLey } from '../sim/decisiones-ia';
import type { AccionDeuda } from '../sim/jugar-deuda';
import { enObras, FIN, FINES, type Fin, type Proyecto } from '../sim/obras';
import {
  condicionesPrestamo,
  cuentasDe,
  impedimentoPrestamo,
  popularidadDeLasAyudas,
  quedaPorPedir,
  type CondicionesPrestamo,
} from '../sim/proyectos';
import { totalIngresos } from '../sim/presupuesto';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import {
  barraDeResultados,
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  puntos,
  RESULTADOS,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { nombreMinisterio } from './nombres-gobierno';
import { ICONO_MINISTERIO } from './presupuesto-en-vivo';
import './estilos/gobierno.css';
import './estilos/prestamos.css';

const c = 'juego.prestamos';

/** Lo que se está preparando (se conserva al cambiar de mes). */
export interface BorradorPrestamo {
  fin: Fin;
  /** Lo que se pide, en centésimas de lo que ingresa el Estado en un año. */
  parte: number;
}
export const borradorPrestamo = (): BorradorPrestamo => ({ fin: 'obras', parte: 5 });

export const iconoDelFin = (fin: Fin): NombreIcono =>
  fin === 'corriente' ? 'billete' : ICONO_MINISTERIO[FIN[fin].ministerio];
export const nombreDelFin = (fin: Fin): string => t(`${c}.fines.${fin}.nombre`);

const anios = (n: number | null): string =>
  n === null ? t(`${c}.noSePaga`) : t(`${c}.${n === 1 ? 'unAnio' : 'anios'}`, { n });
const mesesTexto = (n: number): string => t(`${c}.${n === 1 ? 'unMes' : 'meses'}`, { n });

export interface OpcionesPrestamos {
  estado: PaisConDatos;
  fecha: string;
  borrador: BorradorPrestamo;
  /** Manda al motor lo que se decide. */
  decidir: (accion: AccionDeuda) => void;
  /** Se está moviendo un mando: no hay que repintar. */
  alMover: (moviendo: boolean) => void;
  /** Se ha elegido otra cosa: hay que repintar. */
  alElegir: () => void;
}

/** Lo que se compara de un vistazo entre unos fines y otros, con el mismo dinero. */
function resumenDe(fin: Fin, con: CondicionesPrestamo): string {
  if (FIN[fin].hogares) return t(`${c}.nadaQueda`);
  return t(`${c}.resumen`, { bien: porCiento(con.sale.bien), anios: anios(con.da.bien.anios) });
}

/** Lo que da cada resultado, en una tabla. */
function tablaDeResultados({ da, sale }: CondicionesPrestamo): HTMLElement {
  const celda = (texto: string, valor: number): HTMLElement =>
    el('td', { 'data-tono': tonoDe(valor) }, texto);
  return el(
    'table',
    { class: 'gob__efectos prestamos__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        ...['siSale', 'economia', 'recauda', 'pagado', 'popularidad'].map((id) =>
          el('th', { scope: 'col' }, t(`${c}.columnas.${id}`)),
        ),
      ),
    ),
    el(
      'tbody',
      {},
      ...RESULTADOS.map((r) => {
        const x = da[r];
        return el(
          'tr',
          { 'data-resultado': r },
          el(
            'th',
            { scope: 'row' },
            t(`${c}.resultados.${r}`),
            el('small', {}, porCiento(sale[r])),
          ),
          celda(cambioPorCiento(x.economia), Math.round(1000 * x.economia)),
          celda(dineroConSigno(x.recauda), Math.round(x.recauda / 1e6)),
          celda(anios(x.anios), x.anios === null ? -1 : 0),
          celda(puntos(x.popularidad), x.popularidad),
        );
      }),
    ),
  );
}

/** Lo que se prepara: cuánto, lo que cuesta y lo que puede dar. */
function preparar(opciones: OpcionesPrestamos): HTMLElement {
  const { estado, fecha, borrador } = opciones;
  const { fin } = borrador;
  const d = FIN[fin];
  const { presupuesto } = estado;
  const ingresos = totalIngresos(presupuesto);
  const impide = impedimentoPrestamo(estado, fin);
  const minimo = Math.round(100 * config.minimo);
  const maximo = Math.max(
    minimo,
    Math.floor((100 * quedaPorPedir(presupuesto)) / Math.max(1, ingresos) + 1e-6),
  );
  borrador.parte = Math.min(maximo, Math.max(minimo, borrador.parte));
  const importe = (): number => (ingresos * borrador.parte) / 100;
  const detalle = el('div', { class: 'prestamos__detalle', 'aria-live': 'polite' });
  const pedir = boton(
    '',
    () => {
      sonar('presupuestoAprobado');
      opciones.decidir({ tipo: 'prestamo', fin, importe: importe() });
    },
    { class: 'boton boton--principal', disabled: impide !== null },
  );
  const probar = (): void => {
    const con = condicionesPrestamo(estado, fin, importe(), fecha);
    pedir.textContent = t(`${c}.pedir`, { dinero: dolares(con.importe) });
    detalle.replaceChildren(
      ...[
        cifras(
          cifra(t(`${c}.interes`), porcentaje(100 * con.tipo)),
          cifra(t(`${c}.${d.hogares ? 'dura' : 'obras'}`), mesesTexto(con.meses)),
          cifra(t(`${c}.intereses`), dolares(con.intereses), 'mal'),
          con.mantener > 0 ? cifra(t(`${c}.mantener`), dolares(con.mantener), 'mal') : null,
          d.hogares
            ? cifra(
                t(`${c}.mientras`),
                puntos(popularidadDeLasAyudas(presupuesto, con.importe)),
                'bien',
              )
            : null,
        ),
        ...(d.hogares
          ? [nota(t(`${c}.alAcabar`, { puntos: puntos(con.da.regular.popularidad) }))]
          : [barraDeResultados(con.sale), tablaDeResultados(con)]),
      ].filter((x): x is HTMLElement => x !== null),
    );
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.cuanto`),
    min: minimo,
    max: Math.max(minimo + 1, maximo),
    paso: 100 * config.paso,
    valor: borrador.parte,
    formato: (n) =>
      t(`${c}.importe`, { dinero: dolares((ingresos * n) / 100), parte: Math.round(n) }),
    alCambiar: (n) => {
      opciones.alMover(true);
      borrador.parte = Math.min(maximo, n);
      probar();
    },
    alSoltar: () => opciones.alMover(false),
  });
  mando.control.disabled = impide !== null;
  probar();
  return el(
    'section',
    { class: 'prestamos__preparar', 'data-fin': fin },
    el('h4', {}, icono(iconoDelFin(fin)), nombreDelFin(fin)),
    nota(t(`${c}.fines.${fin}.texto`)),
    d.hogares ? null : nota(t(`${c}.depende`, { ministerio: nombreMinisterio(d.ministerio) })),
    mando.elemento,
    detalle,
    impide ? el('p', { class: 'prestamos__impide' }, t(`${c}.impide.${impide}`)) : null,
    el('div', { class: 'prestamos__pie' }, pedir),
  );
}

/** Un préstamo ya pedido: cómo van las obras o, al terminar, lo que da y lo que ha costado. */
function tarjeta(p: Proyecto, estado: PaisConDatos, fecha: string): HTMLElement {
  const d = FIN[p.fin];
  const total = d.meses;
  const hechas = enObras(p) ? 1 - p.quedan / total : 1;
  const barra = el('span', {});
  barra.style.inlineSize = `${Math.round(100 * hechas)}%`;
  const { recauda, cuesta } = cuentasDe(p, estado.presupuesto, fecha);
  const saldo = p.ganado - p.pagado;
  const resultado: ResultadoLey | undefined = p.resultado;
  const situacion = (): string => {
    if (p.parada) return t(`${c}.parada`, { meses: mesesTexto(p.parada) });
    if (enObras(p))
      return t(`${c}.${d.hogares ? 'repartiendo' : 'enObras'}`, { meses: mesesTexto(p.quedan) });
    if (p.abandonada) return t(`${c}.abandonada`);
    if (d.hogares) return t(`${c}.repartido`);
    return t(`${c}.termino`, {
      fecha: formatearFechaLarga(p.termina ?? fecha),
      resultado: t(`${c}.resultados.${resultado ?? 'regular'}`).toLowerCase(),
    });
  };
  const datos: Hijo[] = enObras(p)
    ? [
        cifra(t(`${c}.gastado`), dolares(p.gastado)),
        cifra(t(`${c}.interes`), porcentaje(100 * p.tipo)),
      ]
    : [
        cifra(t(`${c}.daAlAnio`), dolares(recauda), recauda > 0 ? 'bien' : undefined),
        cifra(t(`${c}.cuestaAlAnio`), dolares(cuesta), 'mal'),
        cifra(t(`${c}.hastaHoy`), dineroConSigno(saldo), tonoDe(Math.round(saldo / 1e6))),
      ];
  return el(
    'li',
    { class: 'prestamos__tarjeta', 'data-resultado': p.abandonada ? 'mal' : resultado },
    el(
      'h4',
      {},
      icono(iconoDelFin(p.fin)),
      nombreDelFin(p.fin),
      el('span', {}, dolares(Math.max(p.importe, p.gastado))),
    ),
    enObras(p)
      ? el(
          'div',
          {
            class: 'prestamos__avance',
            role: 'progressbar',
            'aria-label': t(`${c}.avance`),
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': Math.round(100 * hechas),
          },
          barra,
        )
      : null,
    nota(situacion()),
    cifras(...datos),
  );
}

export function panelPrestamos(opciones: OpcionesPrestamos): HTMLElement {
  const { estado, fecha, borrador } = opciones;
  const { presupuesto } = estado;
  const importe = (totalIngresos(presupuesto) * borrador.parte) / 100;
  const lista = el(
    'div',
    { class: 'prestamos__fines', role: 'group', 'aria-label': t(`${c}.paraQue`) },
    ...FINES.map((fin) => {
      const b = boton('', () => {
        borrador.fin = fin;
        opciones.alElegir();
      });
      b.className = 'prestamos__fin';
      b.dataset.fin = fin;
      b.setAttribute('aria-pressed', String(fin === borrador.fin));
      const obra = presupuesto.proyectos?.some((p) => p.fin === fin && enObras(p));
      b.append(
        icono(iconoDelFin(fin)),
        el('strong', {}, nombreDelFin(fin)),
        el(
          'span',
          {},
          obra
            ? t(`${c}.yaEnObras`)
            : resumenDe(fin, condicionesPrestamo(estado, fin, importe, fecha)),
        ),
      );
      return b;
    }),
  );
  // (Primero los que siguen en obras y, de los terminados, los últimos.)
  const pedidos = [...(presupuesto.proyectos ?? [])].reverse();
  const enOrden = [...pedidos.filter(enObras), ...pedidos.filter((p) => !enObras(p))];
  return el(
    'div',
    { class: 'gob prestamos' },
    nota(t(`${c}.intro`)),
    el('div', { class: 'prestamos__cuerpo' }, lista, preparar(opciones)),
    ...(enOrden.length > 0
      ? [
          titulo(t(`${c}.pedidos`)),
          el(
            'ul',
            { class: 'prestamos__tarjetas' },
            ...enOrden.map((p) => tarjeta(p, estado, fecha)),
          ),
        ]
      : []),
  );
}
