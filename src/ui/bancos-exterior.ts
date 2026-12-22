/**
 * Economía › Bancos, protegerse o ayudar (tarea f28-t2): en qué países tienen su dinero los bancos, cómo
 * están los de allí y lo que se puede hacer: sacar la mitad, prestar dinero a un país en crisis o
 * garantizar todos los ahorros del propio. Antes de decidir se ve lo que cuesta.
 */
import { formatearFecha } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import { estadoDe, type Banca } from '../sim/banca';
import cifras from '../sim/config/crisis-bancaria.json';
import { dineroEn } from '../sim/contagio';
import { bancaEnApuros } from '../sim/crisis-bancaria';
import { pibNominal } from '../sim/economia';
import type { Partida } from '../sim/partida';
import {
  preverExposicion,
  prestamoMaximo,
  primaDeLaGarantia,
  type AccionBanca,
} from '../sim/politica-bancaria';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { conSigno, nombrePais } from './hechos-vista';

/** Los países con más dinero de los bancos, y los que están en crisis aunque tengan menos. */
const MAYORES = 8;
const PASOS = 20;
const c = 'juego.bancos.exterior';

/** Lo que se está preparando (se conserva al refrescar la pestaña cada mes). */
export interface PreparadoFuera {
  pais: string;
  que: 'exposicion' | 'prestar';
  /** De lo que se puede prestar, cuánto (de 0 a PASOS). */
  pasos?: number;
}

type EstadoFuera = 'impago' | 'crisis' | 'debil' | 'justo' | 'solido';
/** Cómo están los bancos de un país: como el peor de los suyos. */
function estadoDeLaBanca(partida: Partida, pais: string): EstadoFuera {
  const estado = partida.paises[pais] as PaisConDatos;
  if (estado.mercado?.programa?.tipo === 'impago') return 'impago';
  if (bancaEnApuros(estado)) return 'crisis';
  const { banca } = estado;
  const estados = new Set(banca?.bancos.map((b) => estadoDe(b, banca)));
  return estados.has('debil') ? 'debil' : estados.has('justo') ? 'justo' : 'solido';
}

const unDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const boton = (texto: string, alPulsar: () => void, clase = 'boton'): HTMLButtonElement => {
  const b = el('button', { type: 'button', class: clase }, texto);
  b.addEventListener('click', alPulsar);
  return b;
};
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);

/** Lo que haría lo preparado, con su botón de aprobar. */
function confirmar(
  partida: Partida,
  preparado: PreparadoFuera,
  cerrar: () => void,
  decidir: (accion: AccionBanca) => void,
): Hijo[] {
  const { paisId } = partida.jugador;
  const { pais, que } = preparado;
  const propio = partida.paises[paisId] as PaisConDatos;
  const nombre = nombrePais(pais);
  const cancelar = boton(t(`${c}.cancelar`), cerrar);
  const aprobar = (texto: string, accion: () => AccionBanca): HTMLElement =>
    boton(
      texto,
      () => {
        sonar('presupuestoAprobado');
        cerrar();
        decidir(accion());
      },
      'boton boton--principal',
    );
  if (que === 'exposicion') {
    const previsto = preverExposicion(partida, paisId, pais);
    if (!previsto) return [nota(t(`${c}.nada`)), cancelar];
    return [
      nota(
        t(`${c}.sacarTexto`, {
          saca: dolares(previsto.saca),
          pierde: dolares(previsto.pierde),
          pais: nombre,
        }),
      ),
      el(
        'div',
        { class: 'banco__pie' },
        aprobar(t(`${c}.sacarAprobar`), () => ({ tipo: 'exposicion', pais })),
        cancelar,
      ),
    ];
  }
  const maximo = prestamoMaximo(partida, paisId, pais);
  if (maximo <= 0) return [nota(t(`${c}.nada`)), cancelar];
  const { tipo, meses, popularidad } = cifras.prestamo;
  const resultado = el('p', { class: 'banco__nota', 'aria-live': 'polite' });
  const dinero = (): number => (maximo * (preparado.pasos ?? PASOS)) / PASOS;
  const pintar = (): void => {
    const presta = dinero();
    resultado.textContent = t(`${c}.prestarTexto`, {
      pais: nombre,
      anios: meses / 12,
      tipo,
      popularidad: conSigno((-popularidad * 100 * presta) / pibNominal(propio.economia)),
      tesoreria: dineroConSigno(propio.tesoreria - presta),
    });
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.prestarCuanto`),
    min: 1,
    max: PASOS,
    valor: preparado.pasos ?? PASOS,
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
      aprobar(t(`${c}.prestarAprobar`), () => ({ tipo: 'prestar', pais, dinero: dinero() })),
      cancelar,
    ),
  ];
}

/** El dinero que tienen fuera, país a país, y lo que se ha prestado. */
export function panelExterior(
  partida: Partida,
  banca: Banca,
  preparado: PreparadoFuera | null,
  alPreparar: (nuevo: PreparadoFuera | null) => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const { paisId } = partida.jugador;
  const propio = partida.paises[paisId] as PaisConDatos;
  const { nivelPrecios } = propio.economia;
  const todos = Object.entries(banca.exposicion).sort((a, b) => b[1] - a[1]);
  const mayores = todos.slice(0, MAYORES).map(([id]) => id);
  const enCrisis = Object.keys(partida.paises)
    .filter((id) => !mayores.includes(id) && prestamoMaximo(partida, paisId, id) > 0)
    .sort((a, b) => prestamoMaximo(partida, paisId, b) - prestamoMaximo(partida, paisId, a))
    .slice(0, 4);
  const filas = [...mayores, ...enCrisis].flatMap((id) => {
    const estado = estadoDeLaBanca(partida, id);
    const dinero = dineroEn(banca, id) * nivelPrecios;
    const saca = preverExposicion(partida, paisId, id);
    const sacar = boton(t(`${c}.sacar`), () => alPreparar({ pais: id, que: 'exposicion' }));
    sacar.dataset.accion = 'exposicion';
    sacar.disabled = !saca || saca.desde !== null;
    if (saca?.desde) sacar.title = t(`${c}.espera`, { fecha: formatearFecha(saca.desde) });
    const prestar =
      prestamoMaximo(partida, paisId, id) > 0
        ? boton(t(`${c}.prestar`), () => alPreparar({ pais: id, que: 'prestar' }))
        : null;
    if (prestar) prestar.dataset.accion = 'prestar';
    const fila = el(
      'tr',
      { 'data-pais': id },
      el(
        'th',
        { scope: 'row' },
        el('span', { class: 'bancos__nombre' }, nombrePais(id)),
        el('span', { class: 'bancos__estado', 'data-estado': estado }, t(`${c}.estados.${estado}`)),
      ),
      el(
        'td',
        {},
        dinero > 0 ? dolares(dinero) : '—',
        dinero > 0
          ? el('small', {}, `${unDecimal.format(100 * (banca.exposicion[id] ?? 0))} %`)
          : null,
      ),
      el('td', { class: 'bancos__acciones' }, dinero > 0 ? sacar : null, prestar),
    );
    if (preparado?.pais !== id) return [fila];
    return [
      fila,
      el(
        'tr',
        { class: 'bancos__preparado' },
        el('td', { colspan: 3 }, ...confirmar(partida, preparado, () => alPreparar(null), decidir)),
      ),
    ];
  });
  const cabeza = (['pais', 'dinero', 'acciones'] as const).map((id) =>
    el('th', { scope: 'col' }, t(`${c}.${id}`)),
  );
  const prestamos = propio.prestamos ?? [];
  return el(
    'div',
    { class: 'banco__panel bancos__exterior' },
    el('h3', { class: 'panel-pais__apartado' }, t(`${c}.titulo`)),
    nota(t(`${c}.texto`)),
    el(
      'table',
      { class: 'banco__tabla' },
      el('thead', {}, el('tr', {}, ...cabeza)),
      el('tbody', {}, ...filas),
    ),
    prestamos.length > 0
      ? el(
          'ul',
          { class: 'bancos__prestamos', 'aria-label': t(`${c}.prestamos`) },
          ...prestamos.map((p) =>
            el(
              'li',
              {},
              el('span', {}, t(`${c}.prestado`, { pais: nombrePais(p.a) })),
              el('strong', {}, dolares(p.dinero)),
              el('small', {}, t(`${c}.vence`, { fecha: formatearFecha(p.vence) })),
            ),
          ),
        )
      : null,
  );
}

/** Garantizar todos los ahorros, o dejar de hacerlo, con lo que cuesta. */
export function panelGarantia(
  partida: Partida,
  banca: Banca,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const propio = partida.paises[partida.jugador.paisId] as PaisConDatos;
  const activa = Boolean(banca.garantia);
  const g = 'juego.bancos.garantia';
  return el(
    'div',
    { class: 'banco__panel', 'data-garantia': String(activa) },
    el('h3', { class: 'panel-pais__apartado' }, t(`${g}.titulo`)),
    nota(
      t(`${g}.${activa ? 'activa' : 'texto'}`, {
        prima: unDecimal.format(primaDeLaGarantia(propio)),
        fecha: banca.garantia ? formatearFecha(banca.garantia) : '',
        menos: `${Math.round(100 * (1 - cifras.panico.conGarantia))} %`,
        veces: cifras.caer.conGarantia,
      }),
    ),
    el(
      'div',
      { class: 'banco__pie' },
      boton(t(`${g}.${activa ? 'retirar' : 'aprobar'}`), () => {
        sonar('presupuestoAprobado');
        decidir({ tipo: 'garantia', activa: !activa });
      }),
    ),
  );
}
