/**
 * Economía › Comercio › Reservas: lo que guarda el Estado de cada producto, comprar cuando está barato, vender cuando está caro,
 * sacarlo al país si falta, y las órdenes que lo hacen solas al llegar a un precio.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  BIENES_QUE_SE_GUARDAN,
  frenteALoNormal,
  gastoDelAlmacen,
  guardadoDe,
  MESES_DE_SUELTA,
  preverReserva,
  type AccionReserva,
  type BienGuardable,
  type Guardado,
  type OrdenDeReserva,
  type PideReserva,
  type PrevisionReserva,
} from '../sim/almacen';
import { precioDeHoy } from '../sim/bienes';
import { conComercio, type ConComercio } from '../sim/comercio';
import type { Partida } from '../sim/partida';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  desplegable,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { elPrecio } from './mercado-mundial-vista';
import { bienEnFrase, cantidadDeBien, iconoBien, nombreBien, precioDeBien } from './nombres-bienes';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/comercio.css';
import './estilos/contratos.css';
import './estilos/almacen.css';

const v = 'juego.reservas';
const QUE = ['compra', 'vende', 'suelta'] as const;
type Que = (typeof QUE)[number];
const ICONO: Record<Que, NombreIcono> = {
  compra: 'importar',
  vende: 'exportar',
  suelta: 'reparto',
};

interface Mirada {
  partida: string;
  que: Que;
  bien?: BienGuardable | undefined;
  /** La parte de lo más que se puede mover (0 a 1). */
  parte: number;
  meses: number;
  /** El precio de la orden, frente al de hoy (tanto por uno); sin él, no se está preparando ninguna. */
  orden?: number | undefined;
}
const empezar = (partida: Partida): Mirada => ({
  ...{ partida: partida.id, que: 'compra' as const, parte: 0.5, meses: MESES_DE_SUELTA[1]! },
});
let mirada: Mirada = { partida: '', que: 'compra', parte: 0.5, meses: 6 };
const alDia = (partida: Partida): Mirada => {
  if (mirada.partida !== partida.id) mirada = empezar(partida);
  return mirada;
};
/** Deja un producto elegido (desde el mercado mundial o el resumen). */
export function mirarReserva(partida: Partida, bien: BienGuardable, que: Que = 'compra'): void {
  mirada = { ...empezar(partida), bien, que };
}

interface Contexto {
  partida: Partida;
  pais: string;
  estado: ConComercio;
  mandar: (accion: AccionReserva) => void;
  elige: (cambios: Partial<Mirada>) => void;
}
export function vistaReservas(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  alDia(partida);
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos reservas',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const contexto: Contexto = {
        ...{ partida, pais, estado },
        mandar: (accion) => {
          opciones.decidir({ tipo: 'reserva', accion });
          vista.actualizar();
        },
        elige: (cambios) => {
          sonar('pestana');
          Object.assign(alDia(partida), cambios);
          vista.actualizar();
        },
      };
      sitio.replaceChildren(loGuardado(contexto), mover(contexto), ...lasOrdenes(contexto));
    },
  );
  return vista;
}
const suyos = (estado: ConComercio): [BienGuardable, Guardado][] =>
  Object.entries(estado.comercio.almacen?.hay ?? {}) as [BienGuardable, Guardado][];

// ── Lo que hay ──

function loGuardado(contexto: Contexto): HTMLElement {
  const { partida, estado } = contexto;
  const g = `${v}.hay`;
  const nivel = estado.economia.nivelPrecios;
  const lista = suyos(estado)
    .map(([bien, x]) => ({ bien, x, vale: x.hay * precioDeHoy(partida, bien) * nivel }))
    .sort((a, b) => b.vale - a.vale);
  const { gana = 0, gasto = 0 } = estado.comercio.almacen ?? {};
  const vale = lista.reduce((n, y) => n + y.vale, 0);
  const costo = lista.reduce((n, { x }) => n + x.hay * x.pagado * nivel, 0);
  const ganado = gana - gasto;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'guardado' },
    titulo(t(`${g}.titulo`), lista.length || undefined),
    lista.length || gana || gasto
      ? cifras(
          cifra(t(`${g}.vale`), dolares(vale)),
          vale
            ? cifra(
                t(`${g}.siSeVende`),
                dineroConSigno(vale - costo),
                tonoDe(vale - costo),
                t(`${g}.siSeVendeQue`),
              )
            : null,
          vale ? cifra(t(`${g}.gasto`), dolares(gastoDelAlmacen(estado)), 'mal') : null,
          gana || gasto
            ? cifra(t(`${g}.ganado`), dineroConSigno(ganado), tonoDe(ganado), t(`${g}.ganadoQue`))
            : null,
        )
      : nota(t(`${g}.nada`)),
    lista.length
      ? el('ul', { class: 'contratos__lista' }, ...lista.map((y) => uno(contexto, y.bien, y.x)))
      : null,
  );
}
function uno(contexto: Contexto, bien: BienGuardable, x: Guardado): HTMLElement {
  const { partida, pais, estado, elige, mandar } = contexto;
  const g = `${v}.hay`;
  const cambia = precioDeHoy(partida, bien) / Math.max(1e-9, x.pagado) - 1;
  const { meses } = preverReserva(partida, pais, { bien, que: 'vende', cantidad: 0 });
  const suelta = estado.comercio.almacen?.suelta?.[bien];
  const ir = (que: Que): HTMLElement =>
    boton(t(`${v}.que.${que}`), () => elige({ bien, que, parte: 1, orden: undefined }), {
      class: 'boton boton--pequeno',
      'data-foco': `${que}-${bien}`,
    });
  return el(
    'li',
    { 'data-bien': bien },
    el(
      'div',
      { class: 'contratos__que contratos__fila reservas__fila' },
      icono(iconoBien(bien)),
      el(
        'span',
        {},
        el('strong', {}, nombreBien(bien)),
        el(
          'small',
          {},
          t(`${g}.cuanto`, {
            cantidad: cantidadDeBien(bien, x.hay),
            meses: tiempo(meses),
          }),
        ),
      ),
      el(
        'em',
        {
          'data-tono': tonoDe(cambia),
          title: t(`${g}.pagado`, { precio: precioDeBien(bien, x.pagado) }),
        },
        cambioPorCiento(cambia),
      ),
    ),
    suelta
      ? el(
          'p',
          { class: 'gob__nota' },
          t(`${g}.saliendo`, {
            cantidad: cantidadDeBien(bien, suelta.alMes),
            fecha: formatearFechaLarga(suelta.hasta),
          }),
        )
      : null,
    el(
      'div',
      { class: 'gob__acciones' },
      ir('vende'),
      suelta
        ? boton(t(`${g}.parar`), () => mandar({ para: bien }), {
            class: 'boton boton--pequeno',
            'data-foco': `para-${bien}`,
          })
        : ir('suelta'),
    ),
  );
}
/** «3 meses», «menos de un mes». */
const tiempo = (meses: number): string =>
  meses < 1
    ? t(`${v}.menosDeUnMes`)
    : meses < 1.5
      ? t(`${v}.unMes`)
      : t(`${v}.meses`, { n: String(Math.round(meses)) });

// ── Comprar, vender o sacar al país ──

function mover(contexto: Contexto): HTMLElement {
  const { partida, estado, elige } = contexto;
  const m = mirada;
  const hay = suyos(estado).map(([bien]) => bien);
  const que = hay.length ? m.que : 'compra';
  const caro = (bien: BienGuardable): number => frenteALoNormal(partida, bien);
  const lista = (que === 'compra' ? [...BIENES_QUE_SE_GUARDAN] : hay).sort((a, b) =>
    que === 'compra' ? caro(a) - caro(b) : caro(b) - caro(a),
  );
  const bien = m.bien && lista.includes(m.bien) ? m.bien : lista[0]!;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'mover' },
    titulo(t(`${v}.mover`)),
    nota(t(`${v}.nota`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.mover`) },
      ...QUE.map((x) => {
        const b = boton('', () => elige({ que: x, bien: undefined, orden: undefined }), {
          class: 'industria__candidato',
          'aria-pressed': String(x === que),
          'data-foco': `que-${x}`,
          ...(x !== 'compra' && !hay.length ? { disabled: '', title: t(`${v}.sinNada`) } : {}),
        });
        b.append(icono(ICONO[x]), el('span', {}, t(`${v}.que.${x}`)));
        return b;
      }),
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.producto`) },
      el('span', {}, t(`${v}.frente`)),
      ...lista.slice(0, 6).map((x) => {
        const n = caro(x);
        const b = boton('', () => elige({ bien: x, orden: undefined }), {
          class: 'industria__candidato',
          'aria-pressed': String(x === bien),
          'data-foco': `bien-${x}`,
        });
        b.append(
          icono(iconoBien(x)),
          el('span', {}, nombreBien(x)),
          el('small', { 'data-tono': tonoDe(que === 'compra' ? -n : n) }, cambioPorCiento(n)),
        );
        return b;
      }),
    ),
    que === 'compra'
      ? desplegable(
          t(`${v}.otro`),
          'reserva-bien',
          BIENES_QUE_SE_GUARDAN.map((x): [string, string] => [x, nombreBien(x)]).sort((a, b) =>
            a[1].localeCompare(b[1], 'es'),
          ),
          bien,
          (x) => elige({ bien: x as BienGuardable, orden: undefined }),
        )
      : null,
    ...loElegido(contexto, bien, que),
  );
}
function loElegido(contexto: Contexto, bien: BienGuardable, que: Que): HTMLElement[] {
  const { partida, pais, estado, elige } = contexto;
  const m = mirada;
  const guardado = guardadoDe(estado, bien);
  const { maximo, tope } = preverReserva(partida, pais, { bien, que, cantidad: 1e-6 });
  const grafico = elPrecio(partida, bien, {
    alto: 130,
    ...(guardado ? { referencia: { valor: guardado.pagado, etiqueta: t(`${v}.pagado`) } } : {}),
  });
  const pide = (): PideReserva => ({
    ...{ bien, que, cantidad: Number((maximo * m.parte).toPrecision(4)) },
    ...(que === 'suelta' ? { meses: m.meses } : {}),
  });
  const previsto = el('div', { class: 'industria__previsto', 'aria-live': 'polite' });
  const pintar = (): void =>
    previsto.replaceChildren(...loPrevisto(contexto, pide(), preverReserva(partida, pais, pide())));
  if (!(maximo > 0)) {
    return [
      ...grafico,
      nota(t(`${v}.no.${tope === 'dinero' ? 'dinero' : que === 'compra' ? 'lleno' : 'vacio'}`)),
    ];
  }
  const cantidad = crearDeslizador({
    etiqueta: t(`${v}.cantidad`),
    min: 2,
    max: 100,
    valor: Math.max(2, Math.round(100 * m.parte)),
    formato: (x) => cantidadDeBien(bien, (maximo * x) / 100),
    ayuda: t(`${v}.tope.${tope}`, { cantidad: cantidadDeBien(bien, maximo) }),
    alCambiar: (x) => {
      m.parte = x / 100;
      pintar();
    },
  });
  cantidad.control.dataset.foco = 'reserva-cantidad';
  pintar();
  return [
    ...grafico,
    cantidad.elemento,
    ...(que === 'suelta'
      ? [
          el(
            'div',
            { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.durante`) },
            el('span', {}, t(`${v}.durante`)),
            ...MESES_DE_SUELTA.map((n) =>
              boton(t(`${v}.meses`, { n: String(n) }), () => elige({ meses: n }), {
                class: 'industria__candidato',
                'aria-pressed': String(n === m.meses),
                'data-foco': `meses-${n}`,
              }),
            ),
          ),
        ]
      : []),
    previsto,
    ...(que === 'suelta' ? [] : laOrden(contexto, bien, que, pide)),
  ];
}
function loPrevisto({ mandar }: Contexto, pide: PideReserva, p: PrevisionReserva): HTMLElement[] {
  const { bien, que, cantidad } = pide;
  const f = `${v}.cifras`;
  const alMenos = (n: number): boolean => Math.abs(n) >= 0.0005;
  return [
    cifras(
      cifra(t(`${f}.${que}`), dolares(p.dinero), que === 'compra' ? 'mal' : 'bien'),
      cifra(t(`${f}.precio`), precioDeBien(bien, p.precio)),
      que === 'compra'
        ? null
        : cifra(t(`${f}.gana`), dineroConSigno(p.gana), tonoDe(p.gana), t(`${f}.ganaQue`)),
      que === 'compra' ? cifra(t(`${f}.alMes`), dolares(p.alMes), 'mal') : null,
      que === 'compra'
        ? cifra(t(`${f}.para`), tiempo(p.meses), undefined, t(`${f}.paraQue`))
        : null,
      que === 'compra'
        ? cifra(t(`${f}.empata`), cambioPorCiento(p.empata), undefined, t(`${f}.empataQue`))
        : null,
      alMenos(p.mundo) ? cifra(t(`${f}.mundo`), cambioPorCiento(p.mundo)) : null,
      que === 'suelta' ? cifra(t(`${f}.cubre`), porCiento(p.cubre)) : null,
      alMenos(p.precios)
        ? cifra(t(`${f}.precios`), cambioPorCiento(p.precios), tonoDe(-p.precios))
        : null,
      p.gusto ? cifra(t(`${f}.popularidad`), conSigno(p.gusto), tonoDe(p.gusto)) : null,
    ),
    que === 'suelta' && p.gusto < 0 ? nota(t(`${v}.noEstaCaro`)) : null,
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${v}.hacer.${que}`, { cantidad: cantidadDeBien(bien, cantidad) }),
        () => {
          sonar(que === 'compra' ? 'almacenEntra' : 'almacenSale');
          mandar(pide);
        },
        {
          class: 'boton boton--principal',
          'data-foco': 'reserva-hacer',
          ...(p.no ? { disabled: '', title: t(`${v}.no.${p.no}`) } : {}),
        },
      ),
    ),
    p.no ? nota(t(`${v}.no.${p.no}`)) : null,
  ].filter((x): x is HTMLElement => x !== null);
}
/** Dejar encargado que se haga al llegar a un precio. */
function laOrden(
  { partida, mandar, elige }: Contexto,
  bien: BienGuardable,
  que: 'compra' | 'vende',
  pide: () => PideReserva,
): HTMLElement[] {
  const o = `${v}.orden`;
  const m = mirada;
  if (m.orden === undefined) {
    return [
      el(
        'div',
        { class: 'gob__acciones' },
        boton(t(`${o}.preparar.${que}`), () => elige({ orden: que === 'compra' ? -0.1 : 0.1 }), {
          class: 'boton boton--pequeno',
          'data-foco': 'orden-preparar',
        }),
      ),
    ];
  }
  const hoy = precioDeHoy(partida, bien);
  const precio = (): number => hoy * (1 + (m.orden ?? 0));
  const texto = el('p', { class: 'gob__nota' });
  const pintar = (): void => {
    texto.textContent = t(`${o}.queHace.${que}`, {
      cantidad: cantidadDeBien(bien, pide().cantidad),
      bien: bienEnFrase(bien),
      precio: precioDeBien(bien, precio()),
    });
  };
  const d = crearDeslizador({
    etiqueta: t(`${o}.precio.${que}`),
    min: que === 'compra' ? -40 : 0,
    max: que === 'compra' ? 0 : 60,
    valor: Math.round(100 * m.orden),
    formato: (x) => `${precioDeBien(bien, hoy * (1 + x / 100))} · ${cambioPorCiento(x / 100)}`,
    alCambiar: (x) => {
      m.orden = x / 100;
      pintar();
    },
  });
  d.control.dataset.foco = 'orden-precio';
  pintar();
  return [
    el(
      'div',
      { class: 'reservas__orden' },
      d.elemento,
      texto,
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${o}.dejar`),
          () => {
            sonar('firmaAcuerdo');
            const orden = { bien, que, cantidad: pide().cantidad, precio: precio() };
            m.orden = undefined;
            mandar({ orden });
          },
          { class: 'boton', 'data-foco': 'orden-dejar' },
        ),
        boton(t(`${o}.cancelar`), () => elige({ orden: undefined }), {
          class: 'boton boton--pequeno',
          'data-foco': 'orden-cancelar',
        }),
      ),
    ),
  ];
}
function lasOrdenes({ partida, estado, mandar }: Contexto): HTMLElement[] {
  const ordenes = estado.comercio.almacen?.ordenes ?? [];
  if (!ordenes.length) return [];
  const o = `${v}.orden`;
  const una = (x: OrdenDeReserva): HTMLElement =>
    el(
      'li',
      {},
      icono(iconoBien(x.bien)),
      el(
        'span',
        {},
        t(`${o}.una.${x.que}`, {
          cantidad: cantidadDeBien(x.bien, x.cantidad),
          bien: bienEnFrase(x.bien),
          precio: precioDeBien(x.bien, x.precio),
        }),
        el(
          'small',
          {},
          t(`${o}.hoy`, { precio: precioDeBien(x.bien, precioDeHoy(partida, x.bien)) }),
        ),
      ),
      boton(t(`${o}.quitar`), () => mandar({ quita: { bien: x.bien, que: x.que } }), {
        class: 'boton boton--pequeno',
        'data-foco': `quita-${x.que}-${x.bien}`,
      }),
    );
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'ordenes' },
      titulo(t(`${o}.titulo`), ordenes.length),
      nota(t(`${o}.nota`)),
      el('ul', { class: 'reservas__ordenes' }, ...ordenes.map(una)),
    ),
  ];
}
