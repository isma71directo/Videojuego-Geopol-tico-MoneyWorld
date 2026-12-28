/**
 * Economía › Comercio › Mercado mundial: cada producto con su precio y cómo ha cambiado, quién lo vende, quién lo compra y lo que
 * tiene el país. Desde ahí se propone un contrato para venderlo o comprarlo.
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  BIENES,
  cambioDelPrecio,
  esCombustible,
  esMineral,
  faltaEnElMundo,
  grupoDe,
  GRUPOS_DE_BIENES,
  loQueHay,
  precioDe2010,
  precioDeHoy,
  ramaDe,
  type Bien,
  type BienDeSector,
  type GrupoDeBienes,
} from '../sim/bienes';
import { seGuarda, type BienGuardable } from '../sim/almacen';
import { conComercio } from '../sim/comercio';
import { comprometido, type Papel } from '../sim/contratos';
import { BIENES_QUE_SE_LIMITAN, limiteDe } from '../sim/limites';
import {
  cambiaEn,
  lineasDelPais,
  mercadoDe,
  serieDelPrecio,
  type EnElMercado,
  type LineaDelPais,
} from '../sim/mercado-mundial';
import type { Partida } from '../sim/partida';
import { sitioDeRama } from '../sim/ramas';
import { graficoLineas, minigrafico } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { mirarContrato } from './contratos-vista';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { cantidadDeBien, iconoBien, nombreBien, precioDeBien } from './nombres-bienes';
import { nombreRama } from './nombres-ramas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/mercado-mundial.css';

const v = 'juego.mercadoMundial';
/** Los del país: lo que más vende y lo que más compra. */
const GRUPOS = ['suyos', ...GRUPOS_DE_BIENES] as const;
type Grupo = (typeof GRUPOS)[number];

export interface OpcionesMercado extends OpcionesGobierno {
  /** Abrir la pestaña de los contratos. */
  irAContratos: () => void;
  /** Limitar lo que se vende fuera de un producto. */
  irALimites?: ((bien: BienDeSector) => void) | undefined;
  /** Comprar para la reserva del Estado. */
  irAReservas?: ((bien: BienGuardable) => void) | undefined;
  /** Enseñar en el mapa quién vende y quién compra un producto. */
  verEnElMapa?: ((bien: Bien) => void) | undefined;
}
interface Mirada {
  partida: string;
  grupo: Grupo;
  abierto?: Bien;
}
let mirada: Mirada = { partida: '', grupo: 'suyos' };
const alDia = (partida: Partida): Mirada => {
  if (mirada.partida !== partida.id) mirada = { partida: partida.id, grupo: 'suyos' };
  return mirada;
};
/** Deja abierto un producto (desde el resumen, un contrato o una noticia). */
export function mirarProducto(partida: Partida, bien: Bien): void {
  mirada = { ...alDia(partida), grupo: grupoDe(bien) as GrupoDeBienes, abierto: bien };
}

interface Contexto {
  opciones: OpcionesMercado;
  partida: Partida;
  pais: string;
  lineas: ReadonlyMap<Bien, LineaDelPais>;
  repintar: () => void;
}
export function vistaMercadoMundial(opciones: OpcionesMercado): VistaRefrescable {
  const { partida } = opciones;
  alDia(partida);
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio mercado-mundial',
    (sitio) => {
      const pais = partida.jugador.paisId;
      if (!conComercio(partida.paises[pais])) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const lineas = new Map(lineasDelPais(partida, pais).map((l) => [l.bien, l]));
      sitio.replaceChildren(
        laLista({ opciones, partida, pais, lineas, repintar: () => vista.actualizar() }),
      );
    },
  );
  return vista;
}

const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });
const saldoDe = (l: LineaDelPais | undefined): number => (l ? l.vende - l.compra : 0);
/** Un tono solo si se nota (a partir de medio punto). */
const seNota = (n: number): boolean => Math.abs(n) >= 0.005;

/** Los productos de un grupo; los del país, los que más vende y los que más compra. */
function losDe(grupo: Grupo, lineas: Contexto['lineas']): Bien[] {
  if (grupo !== 'suyos') {
    const pesa = (b: Bien): number => {
      const l = lineas.get(b);
      return l ? l.vende + l.compra : 0;
    };
    return BIENES.filter((b) => grupoDe(b) === grupo).sort((a, b) => pesa(b) - pesa(a));
  }
  const suyas = [...lineas.values()];
  const primeros = (que: 'vende' | 'compra'): Bien[] =>
    [...suyas]
      .sort((a, b) => b[que] - a[que])
      .slice(0, 6)
      .map((l) => l.bien);
  return [...new Set([...primeros('vende'), ...primeros('compra')])].sort(
    (a, b) => saldoDe(lineas.get(b)) - saldoDe(lineas.get(a)),
  );
}
function laLista(contexto: Contexto): HTMLElement {
  const { lineas, repintar } = contexto;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'productos' },
    titulo(t(`${v}.titulo`), BIENES.length),
    nota(t(`${v}.nota`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.grupo`) },
      ...GRUPOS.map((g) =>
        boton(
          t(`${v}.grupos.${g}`),
          () => {
            sonar('pestana');
            mirada.grupo = g;
            repintar();
          },
          {
            class: 'industria__candidato',
            'aria-pressed': String(g === mirada.grupo),
            'data-foco': `grupo-${g}`,
          },
        ),
      ),
    ),
    el(
      'ul',
      { class: 'mercado-mundial__lista' },
      ...losDe(mirada.grupo, lineas).map((bien) => unProducto(contexto, bien)),
    ),
  );
}
function unProducto(contexto: Contexto, bien: Bien): HTMLElement {
  const { partida, lineas, repintar } = contexto;
  const abierto = mirada.abierto === bien;
  const cambia = cambiaEn(partida, bien);
  const saldo = saldoDe(lineas.get(bien));
  const serie = serieDelPrecio(partida, bien).slice(-36);
  const cabeza = el(
    'button',
    {
      type: 'button',
      class: 'mercado-mundial__fila',
      'aria-expanded': String(abierto),
      'data-foco': `bien-${bien}`,
    },
    icono(iconoBien(bien)),
    el(
      'span',
      { class: 'mercado-mundial__nombre' },
      el('strong', {}, nombreBien(bien)),
      el('small', {}, precioDeBien(bien, precioDeHoy(partida, bien))),
    ),
    serie.length > 2
      ? minigrafico(serie, { etiqueta: t(`${v}.evolucion`), ancho: 64, alto: 22 })
      : el('span', {}),
    el(
      'em',
      { 'data-sube': seNota(cambia) ? String(cambia > 0) : undefined, title: t(`${v}.enUnAnio`) },
      seNota(cambia) ? cambioPorCiento(cambia) : t(`${v}.igual`),
    ),
    el(
      'span',
      {
        class: 'mercado-mundial__saldo',
        'data-tono': Math.abs(saldo) < 1e6 ? undefined : tonoDe(saldo),
      },
      el('small', {}, t(`${v}.${saldo >= 0 ? 'vendeMas' : 'compraMas'}`)),
      dolares(Math.abs(saldo)),
    ),
  );
  cabeza.addEventListener('click', () => {
    sonar('pestana');
    mirada.abierto = abierto ? undefined : bien;
    repintar();
  });
  return el(
    'li',
    { 'data-bien': bien, 'data-abierto': abierto ? '' : undefined },
    cabeza,
    ...(abierto ? [elDetalle(contexto, bien)] : []),
  );
}

// ── Un producto ──

function elDetalle(contexto: Contexto, bien: Bien): HTMLElement {
  const { opciones, partida, pais } = contexto;
  const d = `${v}.detalle`;
  const mercado = mercadoDe(partida, bien);
  const hay = loQueHay(partida, pais, bien);
  const hoy = precioDeHoy(partida, bien);
  const gana = (hay.sobra - hay.compra) * (hoy - precioDe2010(bien));
  const puesto = (lista: readonly EnElMercado[]): number =>
    lista.findIndex((x) => x.pais === pais) + 1;
  const [vende, compra] = [puesto(mercado.venden), puesto(mercado.compran)];
  const contratar = (papel: Papel): HTMLElement =>
    boton(
      t(`${d}.${papel}`),
      () => {
        sonar('boton');
        mirarContrato(partida, { papel, bien, con: undefined, precio: 0 });
        opciones.irAContratos();
      },
      { class: 'boton boton--pequeno', 'data-foco': `contrato-${papel}-${bien}` },
    );
  const comprometidos = (['vende', 'compra'] as const).map(
    (papel) => [papel, comprometido(partida, pais, bien, papel)] as const,
  );
  return el(
    'div',
    { class: 'mercado-mundial__detalle' },
    cifras(
      cifra(t(`${d}.hoy`), precioDeBien(bien, hoy)),
      cifra(t(`${d}.desde2010`), cambioPorCiento(cambioDelPrecio(partida, bien) - 1)),
      cifra(t(`${d}.mundo`), dolares(mercado.total * hoy), undefined, t(`${d}.mundoAyuda`)),
      Math.abs(gana) >= 5e6
        ? cifra(
            t(`${d}.${gana > 0 ? 'gana' : 'pierde'}`),
            dolares(Math.abs(gana)),
            tonoDe(gana),
            t(`${d}.ganaAyuda`),
          )
        : null,
    ),
    ...elPrecio(partida, bien),
    ...losMotivos(partida, bien),
    el(
      'div',
      { class: 'comercio__dos' },
      quienes(contexto, 'vende', mercado.venden),
      quienes(contexto, 'compra', mercado.compran),
    ),
    el('h5', {}, t(`${d}.enElPais`, { pais: nombrePais(pais) })),
    el(
      'ul',
      { class: 'mercado-mundial__suyo' },
      ...(
        [
          ['hace', hay.hace, ''],
          ['gasta', hay.gasta, ''],
          ['sobra', hay.sobra, vende ? t(`${d}.puestoVende`, { n: vende }) : ''],
          ['compraFuera', hay.compra, compra ? t(`${d}.puestoCompra`, { n: compra }) : ''],
          ['guarda', hay.guarda, ''],
          ...comprometidos.map(([papel, n]) => [`contrato.${papel}`, n, ''] as const),
        ] as const
      )
        .filter(([que, n]) => n > 0 || que === 'hace' || que === 'gasta')
        .map(([que, n, aparte]) =>
          el(
            'li',
            {},
            el('span', {}, t(`${d}.${que}`)),
            el('strong', {}, n > 0 ? cantidadDeBien(bien, n) : t(`${d}.nada`)),
            aparte ? el('small', {}, aparte) : null,
          ),
        ),
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      hay.hace > 0 ? contratar('vende') : null,
      contratar('compra'),
      opciones.irALimites && hay.sobra > 0 && BIENES_QUE_SE_LIMITAN.includes(bien as BienDeSector)
        ? boton(t(`${d}.limitar`), () => opciones.irALimites!(bien as BienDeSector), {
            class: 'boton boton--pequeno',
            'data-foco': `limitar-${bien}`,
          })
        : null,
      opciones.irAReservas && seGuarda(bien)
        ? boton(t(`${d}.guardar`), () => opciones.irAReservas!(bien), {
            class: 'boton boton--pequeno',
            'data-foco': `guardar-${bien}`,
          })
        : null,
      opciones.verEnElMapa
        ? boton(t(`${d}.mapa`), () => opciones.verEnElMapa!(bien), {
            class: 'boton boton--pequeno',
            'data-foco': `mapa-${bien}`,
          })
        : null,
    ),
  );
}
/** El precio de cada mes, en su medida. */
export function elPrecio(
  partida: Partida,
  bien: Bien,
  {
    alto = 150,
    referencia,
  }: { alto?: number; referencia?: { valor: number; etiqueta: string } } = {},
): HTMLElement[] {
  const serie = serieDelPrecio(partida, bien);
  if (serie.length < 4) return [];
  const [anio, mes] = partida.fecha.split('-').map(Number) as [number, number];
  const precio = precioDe2010(bien);
  const puntos = serie.map((n, i): [number, number] => [
    Math.round(1000 * (anio + (mes - 1 - (serie.length - 1 - i)) / 12)) / 1000,
    Number((precio * n).toPrecision(5)),
  ]);
  return [
    graficoLineas({
      titulo: t(`${v}.evolucion`),
      alto,
      ...(referencia ? { referencias: [referencia] } : {}),
      series: [{ nombre: nombreBien(bien), puntos }],
      formatoX: (x) =>
        Math.abs(x - Math.round(x)) < 0.01
          ? String(Math.round(x))
          : t(`${v}.mesDe`, { mes: 1 + Math.round((12 * (x % 1)) % 12), anio: Math.floor(x) }),
      marcasX: puntos.map(([x]) => x).filter((x) => Math.abs(x - Math.round(x)) < 0.01),
      formatoY: (y) => `${y.toLocaleString('es-ES', { maximumFractionDigits: y < 100 ? 1 : 0 })} $`,
      desdeCero: false,
      aireMinimo: 0.03 * precio,
      etiquetas: false,
    }),
  ];
}
/** Por qué está más caro o más barato: las cosechas, lo que falta y lo que cuesta hacerlo. */
function losMotivos(partida: Partida, bien: Bien): HTMLElement[] {
  const m = `${v}.motivos`;
  const lineas: { pesa: number; linea: HTMLElement }[] = [];
  const pon = (que: string, pesa: number, texto: string, tono?: 'bien' | 'mal'): void => {
    const linea = el('li', { 'data-motivo': que, 'data-tono': tono }, texto);
    lineas.push({ pesa: Math.abs(pesa), linea });
  };
  for (const g of partida.mercado?.golpes ?? []) {
    if (g.bien !== bien || Math.abs(g.parte * g.pesa) < 0.002) continue;
    pon(
      'cosecha',
      g.parte * g.pesa,
      t(`${m}.${g.parte < 0 ? 'mala' : 'buena'}`, {
        suceso: t(`juego.hechos.tipos.${g.por}.nombre`),
        pais: nombrePais(g.pais),
        n: porCiento(Math.abs(g.parte)),
        vende: porCiento(g.pesa),
        fecha: formatearFechaLarga(g.hasta),
      }),
      g.parte < 0 ? 'mal' : 'bien',
    );
  }
  for (const [quien, estado] of Object.entries(partida.paises)) {
    const l = conComercio(estado) ? limiteDe(estado, bien) : undefined;
    if (!l || l.pesa * l.corta < 0.002) continue;
    pon(
      'limite',
      l.pesa * l.corta,
      t(`${m}.limite`, {
        pais: nombrePais(quien),
        hace: t(`juego.contratos.noticia.limite.${l.nivel === 2 ? 'prohibe' : 'limita'}`),
        n: porCiento(l.pesa),
      }),
      'mal',
    );
  }
  const falta = faltaEnElMundo(partida, bien);
  if (falta >= 0.01) pon('falta', falta, t(`${m}.falta`, { n: porCiento(falta) }), 'mal');
  if (!esCombustible(bien) && !esMineral(bien)) {
    const rama = ramaDe(bien);
    const cuesta = (partida.ramas?.precio[sitioDeRama(rama)] ?? 1) - 1;
    if (Math.abs(cuesta) >= 0.01) {
      pon(
        'cuesta',
        cuesta / 3,
        t(`${m}.${cuesta > 0 ? 'cuestaMas' : 'cuestaMenos'}`, {
          sector: nombreRama(rama),
          n: porCiento(Math.abs(cuesta)),
        }),
        cuesta > 0 ? 'mal' : 'bien',
      );
    }
  }
  if (!lineas.length) return [];
  return [
    el('h5', {}, t(`${m}.titulo`)),
    el(
      'ul',
      { class: 'mercado-mundial__motivos' },
      ...lineas
        .sort((a, b) => b.pesa - a.pesa)
        .slice(0, 4)
        .map((x) => x.linea),
    ),
  ];
}
const CUANTOS = 6;
/** Los que más venden (o compran), y el país, aunque no esté entre ellos. */
function quienes(
  { pais }: Contexto,
  que: 'vende' | 'compra',
  lista: readonly EnElMercado[],
): HTMLElement {
  const primeros = lista.slice(0, CUANTOS);
  const suyo = lista.findIndex((x) => x.pais === pais);
  const mayor = primeros[0]?.parte ?? 1;
  const fila = (x: EnElMercado, puesto: number): HTMLElement => {
    const barra = el('span', { class: 'comercio__barra', 'data-que': que }, el('i', {}));
    barra.style.setProperty('--n', String(x.parte / mayor));
    return el(
      'li',
      { 'data-pais': x.pais, 'data-suyo': x.pais === pais ? '' : undefined },
      el('span', { class: 'mercado-mundial__puesto' }, `${puesto}.º`),
      el('span', { class: 'mercado-mundial__pais' }, bandera(x.pais), nombrePais(x.pais)),
      el('strong', {}, x.parte < 0.01 ? t(`${v}.menosDeUno`) : porCiento(x.parte)),
      barra,
    );
  };
  return el(
    'div',
    { 'data-parte': `${que}n` },
    el('h5', {}, t(`${v}.detalle.${que}n`)),
    lista.length
      ? el(
          'ol',
          { class: 'mercado-mundial__quienes' },
          ...primeros.map((x, i) => fila(x, i + 1)),
          suyo >= CUANTOS ? fila(lista[suyo]!, suyo + 1) : null,
        )
      : nota(t(`${v}.detalle.nadie`)),
  );
}
