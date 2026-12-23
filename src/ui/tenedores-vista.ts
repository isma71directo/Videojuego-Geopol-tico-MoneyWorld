/**
 * Deuda y Tesoro › A quién se debe (tarea f32-t2): quién tiene la deuda, a quién se ofrece la nueva,
 * los bonos para la población y la venta de deuda a otros países. Lo calcula y lo aplica el motor
 * (src/sim/tenedores.ts y src/sim/quien-presta.ts).
 */
import { urlBandera } from '../av/banderas';
import type { NombreIcono } from '../av/iconos';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import config from '../sim/config/tenedores.json';
import type { AccionDeuda } from '../sim/jugar-deuda';
import type { Partida } from '../sim/partida';
import { totalIngresos } from '../sim/presupuesto';
import {
  comprarianBonos,
  impedimentoAcuerdo,
  impedimentoBonos,
  ofertasDePaises,
  proximoAcuerdo,
  proximosBonos,
  tipoDeLosBonos,
  type OfertaDePais,
} from '../sim/quien-presta';
import {
  ajusteDelTipo,
  INTERESES_BONOS,
  loQueTiene,
  parteDelPais,
  partesDe,
  PREFERENCIAS,
  TENEDORES,
  type InteresBonos,
  type Preferencia,
  type Tenedor,
  type Tenedores,
} from '../sim/tenedores';
import { crearDeslizador } from './componentes/deslizador';
import { barraDePartes } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import './estilos/gobierno.css';
import './estilos/tenedores.css';

const c = 'juego.tenedores';
const b = config.bonos;

export const ICONO_TENEDOR: Readonly<Record<Tenedor, NombreIcono>> = {
  bancos: 'banco',
  fondos: 'bolsa',
  paises: 'mundo',
  poblacion: 'poblacion',
  organismos: 'diplomacia',
};
const ICONO_PREFERENCIA: Readonly<Record<Preferencia, NombreIcono>> = {
  equilibrado: 'comparador',
  bancos: ICONO_TENEDOR.bancos,
  fondos: ICONO_TENEDOR.fondos,
  paises: ICONO_TENEDOR.paises,
};
export const nombreDelTenedor = (quien: Tenedor): string => t(`${c}.quien.${quien}.nombre`);

/** Lo que se está preparando (se conserva al cambiar de mes). */
export interface BorradorTenedores {
  interes: InteresBonos;
  /** Los bonos, en milésimas de lo que ingresa el Estado en un año. */
  bonos: number;
  /** Lo que se vende a un país, en centésimas de lo más que compra. */
  venta: number;
  /** Lo que tenía cada uno la última vez que se ha visto (tanto por uno). */
  antes?: Record<Tenedor, number>;
}
export const borradorTenedores = (): BorradorTenedores => ({
  interes: 'mercado',
  bonos: 30,
  venta: 50,
});

export interface OpcionesTenedores {
  partida: Partida;
  pais: string;
  estado: PaisConDatos;
  borrador: BorradorTenedores;
  decidir: (accion: AccionDeuda) => void;
  alMover: (moviendo: boolean) => void;
  alElegir: () => void;
  /** Lo que va debajo: negociar con los acreedores y pedir ayuda. */
  ademas?: readonly HTMLElement[];
}

export const banderaDe = (id: string): HTMLElement =>
  el('img', { class: 'tenedores__bandera', src: urlBandera(id), alt: '' });

/** Quién tiene la deuda: la barra y, de cada uno, lo que tiene, lo que ha cambiado y lo que supone. */
function reparto(
  estado: PaisConDatos,
  tenedores: Tenedores,
  borrador: BorradorTenedores,
): HTMLElement[] {
  const { presupuesto } = estado;
  const partes = partesDe(presupuesto);
  // (La primera vez, la barra se despliega desde la de 2010.)
  const antes = borrador.antes ?? tenedores.de2010;
  borrador.antes = partes;
  return [
    barraDePartes({
      titulo: t(`${c}.reparto`),
      partes: TENEDORES.map((quien, i) => ({
        etiqueta: nombreDelTenedor(quien),
        valor: partes[quien] * presupuesto.deuda,
        antes: antes[quien] * presupuesto.deuda,
        color: i,
      })),
      formato: dolares,
    }),
    el(
      'ul',
      { class: 'tenedores__lista' },
      ...TENEDORES.filter((quien) => partes[quien] >= 0.005).map((quien) => {
        const cambio = Math.round(100 * partes[quien]) - Math.round(100 * tenedores.de2010[quien]);
        return el(
          'li',
          { 'data-quien': quien },
          icono(ICONO_TENEDOR[quien]),
          el(
            'span',
            {},
            el(
              'strong',
              {},
              `${nombreDelTenedor(quien)} · ${porCiento(partes[quien]).replace(' ', '\u00a0')}`,
            ),
            cambio ? el('small', {}, t(`${c}.desde2010`, { puntos: conSigno(cambio) })) : null,
            el('span', {}, t(`${c}.quien.${quien}.texto`)),
          ),
        );
      }),
    ),
  ];
}

/** Los países a los que más se debe y lo que se puede esperar de cada uno. */
function paisesAcreedores(o: OpcionesTenedores, tenedores: Tenedores): HTMLElement | null {
  const { presupuesto } = o.estado;
  const { fecha } = o.partida;
  // (Lo de sus bancos y ahorradores, y lo que ha comprado su Estado.)
  const filas = Object.keys({ ...tenedores.paises, ...tenedores.tesoros })
    .map((id): [string, number] => [id, loQueTiene(tenedores, id)])
    .filter(([, debe]) => debe > 0.001 * presupuesto.deuda)
    .sort(([, x], [, y]) => y - x)
    .slice(0, 8);
  if (filas.length === 0) return null;
  const animo = (id: string): [string, string] => {
    const contento = tenedores.contentos?.[id];
    const veto = tenedores.vetos?.[id];
    if (veto && fecha < veto) {
      return ['mal', t(`${c}.animo.enfadado`, { fecha: formatearFechaLarga(veto) })];
    }
    if (contento && fecha < contento) {
      return ['bien', t(`${c}.animo.contento`, { fecha: formatearFechaLarga(contento) })];
    }
    return parteDelPais(presupuesto, id) >= config.presion.desde
      ? ['aviso', t(`${c}.animo.puede`)]
      : ['neutro', t(`${c}.animo.nada`)];
  };
  return el(
    'table',
    { class: 'tenedores__paises' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        ...['pais', 'debe', 'parte', 'situacion'].map((id) =>
          el('th', { scope: 'col' }, t(`${c}.columnas.${id}`)),
        ),
      ),
    ),
    el(
      'tbody',
      {},
      ...filas.map(([id, debe]) => {
        const [tono, texto] = animo(id);
        return el(
          'tr',
          { 'data-pais': id },
          el('th', { scope: 'row' }, banderaDe(id), nombrePais(id)),
          el('td', {}, dolares(debe)),
          el('td', {}, porcentaje(100 * parteDelPais(presupuesto, id))),
          el('td', { 'data-tono': tono }, texto),
        );
      }),
    ),
  );
}

/** A quién se ofrece la deuda nueva. */
function preferencias(o: OpcionesTenedores, tenedores: Tenedores): HTMLElement {
  const prima = o.estado.mercado?.prima ?? 0;
  return el(
    'div',
    { class: 'tenedores__preferencias', role: 'group', 'aria-label': t(`${c}.nueva`) },
    ...PREFERENCIAS.map((id) => {
      const ajuste = Math.round(100 * ajusteDelTipo(id, prima)) / 100;
      const elegir = el(
        'button',
        {
          type: 'button',
          class: 'tenedores__preferencia',
          'data-preferencia': id,
          'aria-pressed': String(tenedores.preferencia === id),
        },
        icono(ICONO_PREFERENCIA[id]),
        el('strong', {}, t(`${c}.preferencias.${id}.nombre`)),
        el(
          'b',
          { 'data-tono': ajuste < 0 ? 'bien' : ajuste > 0 ? 'mal' : 'neutro' },
          ajuste ? t(`${c}.interesDeMas`, { n: conSigno(ajuste) }) : t(`${c}.interesIgual`),
        ),
        el('span', {}, t(`${c}.preferencias.${id}.texto`)),
      );
      elegir.addEventListener('click', () => {
        if (tenedores.preferencia === id) return;
        sonar('pestana');
        o.decidir({ tipo: 'preferencia', preferencia: id });
      });
      return elegir;
    }),
  );
}

/** Los bonos para la población: preparar una campaña o ver cómo va. */
function bonos(o: OpcionesTenedores, tenedores: Tenedores): HTMLElement[] {
  const { estado, borrador } = o;
  const { campania } = tenedores;
  const impide = impedimentoBonos(estado, o.partida.fecha);
  if (impide === 'enMarcha' && campania) {
    const parte = campania.vendido / campania.objetivo;
    const barra = el('span', {});
    barra.style.inlineSize = `${Math.min(100, 100 * parte)}%`;
    return [
      el(
        'div',
        { class: 'tenedores__campania' },
        el('strong', {}, t(`${c}.bonos.enMarcha`)),
        el(
          'div',
          {
            class: 'prestamos__avance',
            role: 'img',
            'aria-label': t(`${c}.bonos.vendido`, { parte: porCiento(parte) }),
          },
          barra,
        ),
        nota(
          t(`${c}.bonos.avance`, {
            vendido: dolares(campania.vendido),
            objetivo: dolares(campania.objetivo),
            interes: porcentaje(100 * campania.tipo),
            meses: t(`juego.prestamos.${campania.quedan === 1 ? 'unMes' : 'meses'}`, {
              n: campania.quedan,
            }),
          }),
        ),
      ),
    ];
  }
  const ultima = campania
    ? [
        nota(
          t(`${c}.bonos.ultima`, {
            parte: porCiento(campania.vendido / campania.objetivo),
            dinero: dolares(campania.vendido),
          }),
        ),
      ]
    : [];
  if (impide) {
    return [
      ...ultima,
      el(
        'p',
        { class: 'prestamos__impide' },
        t(`${c}.bonos.impide.${impide}`, {
          fecha: impide === 'hacePoco' ? formatearFechaLarga(proximosBonos(estado)!) : '',
        }),
      ),
    ];
  }
  const ingresos = totalIngresos(estado.presupuesto);
  const importe = (): number => (borrador.bonos / 1000) * ingresos;
  const previsto = el('div', { 'aria-live': 'polite' });
  const lanzar = boton(
    '',
    () => {
      sonar('bonosALaVenta');
      o.decidir({ tipo: 'bonos', interes: borrador.interes, importe: importe() });
    },
    { class: 'boton boton--principal' },
  );
  const pintar = (): void => {
    const compran = comprarianBonos(estado, borrador.interes);
    const parte = compran / importe();
    previsto.replaceChildren(
      cifras(
        cifra(t(`${c}.bonos.compran`), dolares(compran)),
        cifra(
          t(`${c}.bonos.acabara`),
          t(`${c}.bonos.previsto.${parte >= 1.15 ? 'bien' : parte < 0.6 ? 'mal' : 'regular'}`),
          parte >= 1.15 ? 'bien' : parte < 0.6 ? 'mal' : undefined,
        ),
        cifra(
          t(`${c}.bonos.intereses`),
          dolares(Math.min(compran, importe()) * tipoDeLosBonos(estado, borrador.interes)),
        ),
      ),
    );
    lanzar.textContent = t(`${c}.bonos.lanzar`, { dinero: dolares(importe()) });
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.bonos.importe`),
    min: 1000 * b.minimo,
    max: 1000 * b.maximo,
    paso: 1000 * b.paso,
    valor: borrador.bonos,
    formato: (v) =>
      t(`${c}.importe`, { dinero: dolares((v / 1000) * ingresos), parte: porcentaje(v / 10) }),
    alCambiar: (v) => {
      o.alMover(true);
      borrador.bonos = v;
      pintar();
    },
    alSoltar: () => o.alMover(false),
  });
  pintar();
  return [
    el(
      'div',
      { class: 'tenedores__intereses', role: 'group', 'aria-label': t(`${c}.bonos.interes`) },
      el('span', {}, t(`${c}.bonos.interes`)),
      ...INTERESES_BONOS.map((id) => {
        const elegir = el(
          'button',
          {
            type: 'button',
            'data-interes': id,
            'aria-pressed': String(borrador.interes === id),
          },
          t(`${c}.bonos.intereses3.${id}`),
          el('b', {}, porcentaje(100 * tipoDeLosBonos(estado, id))),
        );
        elegir.addEventListener('click', () => {
          sonar('pestana');
          borrador.interes = id;
          o.alElegir();
        });
        return elegir;
      }),
    ),
    mando.elemento,
    previsto,
    ...ultima,
    el('div', { class: 'prestamos__pie' }, lanzar),
  ];
}

/** Vender deuda a un país: quién la compraría y cuánta. */
function venta(o: OpcionesTenedores): HTMLElement[] {
  const { estado, borrador, partida } = o;
  const impide = impedimentoAcuerdo(estado, partida.fecha);
  const ofertas = impide ? [] : ofertasDePaises(partida, o.pais);
  if (ofertas.length === 0) {
    return [
      el(
        'p',
        { class: 'prestamos__impide' },
        t(`${c}.venta.impide.${impide ?? 'nadie'}`, {
          fecha: impide === 'hacePoco' ? formatearFechaLarga(proximoAcuerdo(estado)!) : '',
        }),
      ),
    ];
  }
  const { presupuesto } = estado;
  const importe = (oferta: OfertaDePais): number => (borrador.venta / 100) * oferta.maximo;
  const lista = el('ul', { class: 'tenedores__ofertas' });
  const pintar = (): void => {
    lista.replaceChildren(
      ...ofertas.map((oferta) => {
        const dinero = importe(oferta);
        const tendria =
          ((presupuesto.tenedores!.paises[oferta.pais] ?? 0) + dinero) /
          (presupuesto.deuda + dinero);
        return el(
          'li',
          { 'data-pais': oferta.pais },
          banderaDe(oferta.pais),
          el(
            'span',
            {},
            el('strong', {}, nombrePais(oferta.pais)),
            el(
              'small',
              { 'data-tono': tendria >= config.presion.desde ? 'aviso' : 'neutro' },
              t(`${c}.venta.tendria`, { parte: porcentaje(100 * tendria) }),
            ),
          ),
          boton(t(`${c}.venta.vender`, { dinero: dolares(dinero) }), () => {
            sonar('prestamoFirmado');
            o.decidir({ tipo: 'venderAPais', pais: oferta.pais, importe: dinero });
          }),
        );
      }),
    );
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.venta.importe`),
    min: 10,
    max: 100,
    paso: 5,
    valor: borrador.venta,
    formato: (v) => t(`${c}.venta.deLoMaximo`, { parte: `${v} %` }),
    alCambiar: (v) => {
      o.alMover(true);
      borrador.venta = v;
      pintar();
    },
    alSoltar: () => o.alMover(false),
  });
  pintar();
  return [
    nota(t(`${c}.venta.tipo`, { interes: porcentaje(100 * ofertas[0]!.tipo) })),
    mando.elemento,
    lista,
  ];
}

/** El panel entero. */
export function panelTenedores(o: OpcionesTenedores): HTMLElement {
  const { tenedores } = o.estado.presupuesto;
  if (!tenedores) return el('p', { class: 'economia__vacio' }, t('juego.presupuesto.sinDatos'));
  const apartado = (id: string, ayuda: Hijo, ...hijos: Hijo[]): HTMLElement =>
    el(
      'section',
      { class: 'tenedores__apartado', 'data-apartado': id },
      titulo(t(`${c}.${id}`)),
      ayuda,
      ...hijos,
    );
  return el(
    'div',
    { class: 'tenedores' },
    nota(t(`${c}.intro`)),
    ...reparto(o.estado, tenedores, o.borrador),
    apartado('paises', nota(t(`${c}.paisesAyuda`)), paisesAcreedores(o, tenedores)),
    apartado('nueva', nota(t(`${c}.nuevaAyuda`)), preferencias(o, tenedores)),
    el(
      'div',
      { class: 'tenedores__dos' },
      apartado('aLaPoblacion', nota(t(`${c}.bonos.ayuda`)), ...bonos(o, tenedores)),
      apartado(
        'aUnPais',
        nota(t(`${c}.venta.ayuda`, { parte: porCiento(config.presion.desde) })),
        ...venta(o),
      ),
    ),
    ...(o.ademas ?? []),
  );
}
