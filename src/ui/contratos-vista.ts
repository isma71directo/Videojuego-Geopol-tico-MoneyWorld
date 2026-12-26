/**
 * Economía › Comercio › Contratos (Fase 57): vender o comprar un producto a otro país, tanto al año, a un precio fijo y durante
 * unos años. Lo que ofrecen los demás, los que hay en marcha y uno nuevo, con lo que contestará el otro país y por qué.
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { BIENES, precioDeHoy, type Bien } from '../sim/bienes';
import { conComercio, type ConComercio } from '../sim/comercio';
import config from '../sim/config/contratos.json';
import {
  contratosDelPais,
  famaDe,
  frenteAHoy,
  type Contrato,
  type OfertaDeContrato,
  type Papel,
} from '../sim/contratos';
import {
  ANIOS_DE_CONTRATO,
  CAMBIO_DE_PRECIO,
  conQuienContratar,
  INTERESES,
  loQueCuestaRomper,
  preverContrato,
  queContratar,
  type AccionContratos,
  type Candidato,
  type PideContrato,
  type PrevisionContrato,
} from '../sim/decidir-contratos';
import type { Partida } from '../sim/partida';
import { pedirConfirmacion } from './componentes/confirmacion';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { el } from './dom';
import { boton, cifra, cifras, desplegable, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { bienEnFrase, cantidadDeBien, iconoBien, nombreBien, precioDeBien } from './nombres-bienes';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/empresas.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/contratos.css';

const v = 'juego.contratos';
const PAPELES: readonly Papel[] = ['vende', 'compra'];

/** El contrato que se piensa. */
interface Mirada {
  partida: string;
  papel: Papel;
  bien?: Bien;
  con?: string;
  anios: number;
  /** Sin decirlo, lo que se propone. */
  cantidad?: number;
  /** Frente al precio de hoy (tanto por uno). */
  precio: number;
  /** De qué contrato en marcha se ve todo. */
  abierto?: string;
}
let mirada: Mirada = { partida: '', papel: 'vende', anios: 3, precio: 0 };
const alDia = (partida: Partida): Mirada => {
  if (mirada.partida !== partida.id) {
    mirada = { partida: partida.id, papel: 'vende', anios: 3, precio: 0 };
  }
  return mirada;
};
/** Deja preparado un contrato con ese país (desde su ficha o desde sus socios). */
export function mirarContrato(partida: Partida, cambios: Partial<Omit<Mirada, 'partida'>>): void {
  mirada = { ...alDia(partida), cantidad: undefined, ...cambios };
}

interface Contexto {
  partida: Partida;
  pais: string;
  estado: ConComercio;
  repintar: () => void;
  mandar: (accion: AccionContratos) => void;
}
export function vistaContratos(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  alDia(partida);
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const repintar = (): void => vista.actualizar();
      const contexto: Contexto = {
        partida,
        pais,
        estado,
        repintar,
        mandar: (accion) => {
          opciones.decidir({ tipo: 'contratos', accion });
          repintar();
        },
      };
      sitio.replaceChildren(...lasOfertas(contexto), losQueHay(contexto), elNuevo(contexto));
    },
  );
  return vista;
}

const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });
/** «+3 %», «−2,5 %» frente al precio de hoy; «el de hoy» si es igual. */
const frenteAlDeHoy = (n: number): string =>
  Math.abs(n) < 0.0005
    ? t(`${v}.deHoy`)
    : t(`${v}.frenteAHoy`, { n: conSigno(Math.round(1000 * n) / 10) });
/** Lo que se gana (o se pierde) para quien mira, frente al precio de hoy. */
const loQueGana = (
  partida: Partida,
  c: Pick<Contrato, 'bien' | 'cantidad' | 'precio'>,
  papel: Papel,
) => (papel === 'vende' ? 1 : -1) * frenteAHoy(partida, c);
/** «+171 M$», «−171 M$». */
const conSignoDinero = (n: number): string => `${n > 0 ? '+' : ''}${dolares(n)}`;
const cifraDeGana = (n: number): HTMLElement | null =>
  Math.abs(n) < 1e6
    ? null
    : cifra(t(`${v}.${n >= 0 ? 'gana' : 'pierde'}`), dolares(Math.abs(n)), n > 0 ? 'bien' : 'mal');

// ── Lo que ofrecen ──

function lasOfertas(contexto: Contexto): HTMLElement[] {
  const { partida, pais, estado, repintar, mandar } = contexto;
  const ofertas = (estado.comercio.ofertas ?? []).filter((o) => o.hasta > partida.fecha);
  if (!ofertas.length) return [];
  const o = `${v}.oferta`;
  const una = (x: OfertaDeContrato): HTMLElement => {
    const hoy = precioDeHoy(partida, x.bien);
    const p = preverContrato(partida, pais, x);
    const imposible = p.no && p.no !== 'espera' && p.no !== 'imposible';
    return el(
      'li',
      { class: 'contratos__oferta', 'data-oferta': x.id },
      el(
        'div',
        { class: 'contratos__que' },
        icono(iconoBien(x.bien)),
        el(
          'p',
          {},
          bandera(x.con),
          ' ',
          el(
            'strong',
            {},
            t(`${o}.${x.papel}`, { pais: nombrePais(x.con), bien: bienEnFrase(x.bien) }),
          ),
          el(
            'small',
            {},
            t(`${v}.cuanto`, { cantidad: cantidadDeBien(x.bien, x.cantidad), n: x.anios }),
          ),
        ),
      ),
      cifras(
        cifra(t(`${v}.precio`), precioDeBien(x.bien, x.precio)),
        cifra(t(`${v}.frente`), frenteAlDeHoy(x.precio / hoy - 1)),
        cifra(t(`${v}.vale`), dolares(x.cantidad * x.precio)),
        cifraDeGana(loQueGana(partida, x, x.papel)),
        cifra(t(`${o}.hasta`), formatearFechaLarga(x.hasta)),
      ),
      ...(imposible ? [nota(textoDelNo(p))] : []),
      ...avisoDeMas(x.papel, x.cantidad, p),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${o}.aceptar`),
          () => {
            sonar('firmaAcuerdo');
            mandar({ acepta: x.id });
          },
          {
            class: 'boton boton--pequeno',
            'data-foco': `acepta-${x.id}`,
            ...(imposible ? { disabled: '' } : {}),
          },
        ),
        boton(
          t(`${o}.rechazar`),
          () => {
            sonar('pestana');
            mandar({ rechaza: x.id });
          },
          { class: 'boton boton--pequeno', 'data-foco': `rechaza-${x.id}` },
        ),
        boton(
          t(`${o}.cambiar`),
          () => {
            sonar('pestana');
            const { papel, bien, con, anios, cantidad } = x;
            mirarContrato(partida, {
              papel,
              bien,
              con,
              anios,
              cantidad,
              precio: x.precio / hoy - 1,
            });
            repintar();
          },
          { class: 'boton boton--pequeno', 'data-foco': `cambia-${x.id}` },
        ),
      ),
    );
  };
  return [
    el(
      'section',
      { class: 'banco__panel contratos__ofertas', 'data-parte': 'ofertas' },
      titulo(t(`${o}.titulo`), ofertas.length),
      el('ul', { class: 'contratos__lista' }, ...ofertas.map(una)),
    ),
  ];
}

// ── Los que hay ──

function losQueHay(contexto: Contexto): HTMLElement {
  const { partida, pais, estado } = contexto;
  const m = `${v}.marcha`;
  const suyos = contratosDelPais(partida, pais).filter((c) => c.hasta > partida.fecha);
  const fama = famaDe(estado);
  const { cuesta = 0 } = estado.comercio;
  const suma = (papel: Papel): number =>
    suyos.reduce((n, c) => n + (c[papel] === pais ? c.cantidad * c.precio : 0), 0);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'marcha' },
    titulo(t(`${m}.titulo`), suyos.length || undefined),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${m}.vende`), dolares(suma('vende'))),
      cifra(t(`${m}.compra`), dolares(suma('compra'))),
      cifra(
        t(`${m}.fama`),
        porCiento(fama),
        fama > 0.9 ? 'bien' : fama < 0.7 ? 'mal' : undefined,
        t(`${m}.famaAyuda`),
      ),
      ...(Math.abs(cuesta) >= 1e5
        ? [
            cifra(
              t(`${m}.${cuesta > 0 ? 'cuesta' : 'cobra'}`),
              dolares(Math.abs(cuesta) * estado.economia.nivelPrecios),
              cuesta > 0 ? 'mal' : 'bien',
              t(`${m}.cuestaAyuda`),
            ),
          ]
        : []),
    ),
    ...(suyos.length
      ? [el('ul', { class: 'contratos__lista' }, ...suyos.map((c) => unoEnMarcha(contexto, c)))]
      : [nota(t(`${m}.ninguno`))]),
  );
}
function unoEnMarcha({ partida, pais, mandar, repintar }: Contexto, c: Contrato): HTMLElement {
  const m = `${v}.marcha`;
  const papel: Papel = c.vende === pais ? 'vende' : 'compra';
  const con = papel === 'vende' ? c.compra : c.vende;
  const firmado = c.firma <= partida.fecha;
  const llega = c.llega ?? 1;
  const paga = loQueCuestaRomper(c, partida.fecha) * partida.paises[pais]!.economia!.nivelPrecios;
  const rompe = async (): Promise<void> => {
    const seguro = await pedirConfirmacion({
      titulo: t(`${m}.romper`),
      texto: t(`${m}.${firmado ? 'romperTexto' : 'romperAntes'}`, {
        pais: nombrePais(con),
        dinero: dolares(paga),
      }),
      aceptar: t(`${m}.romperSi`),
      cancelar: t(`${m}.romperNo`),
      peligro: true,
    });
    if (!seguro) return;
    sonar('negociacionRuptura');
    mandar({ rompe: c.id });
  };
  const [de, a, hoy] = [c.firma, c.hasta, partida.fecha].map(Date.parse) as [
    number,
    number,
    number,
  ];
  const barra = el('div', { class: 'industria__progreso' }, el('i', {}));
  barra.style.setProperty('--avance', String(Math.min(1, Math.max(0, (hoy - de) / (a - de)))));
  const gana = loQueGana(partida, c, papel);
  const abierto = mirada.abierto === c.id;
  const cabeza = el(
    'button',
    {
      type: 'button',
      class: 'contratos__que contratos__fila',
      'aria-expanded': String(abierto),
      'data-foco': `abre-${c.id}`,
    },
    icono(iconoBien(c.bien)),
    el(
      'span',
      {},
      bandera(con),
      ' ',
      el(
        'strong',
        {},
        t(`${m}.uno.${papel}`, { pais: nombrePais(con), bien: bienEnFrase(c.bien) }),
      ),
      el(
        'small',
        {},
        `${t('juego.contratos.noticia.alAnio', { cantidad: cantidadDeBien(c.bien, c.cantidad) })} · ${
          firmado
            ? t(`${m}.hasta`, { fecha: formatearFechaLarga(c.hasta) })
            : t(`${m}.firma`, { fecha: formatearFechaLarga(c.firma) })
        }`,
      ),
    ),
    firmado && llega < 1
      ? el('em', { 'data-tono': 'mal' }, t(`${m}.entrega`, { n: porCiento(llega) }))
      : Math.abs(gana) >= 1e6
        ? el('em', { 'data-tono': gana > 0 ? 'bien' : 'mal' }, conSignoDinero(gana))
        : null,
  );
  cabeza.addEventListener('click', () => {
    sonar('pestana');
    mirada.abierto = abierto ? undefined : c.id;
    repintar();
  });
  return el(
    'li',
    { 'data-contrato': c.id, 'data-falla': llega < 1 ? '' : undefined },
    cabeza,
    ...(abierto ? [...(firmado ? [barra] : []), ...elResto()] : []),
  );

  function elResto(): HTMLElement[] {
    return [
      cifras(
        cifra(t(`${v}.precio`), precioDeBien(c.bien, c.precio)),
        cifra(t(`${v}.frente`), frenteAlDeHoy(c.precio / precioDeHoy(partida, c.bien) - 1)),
        cifraDeGana(gana),
        ...(firmado ? [cifra(t(`${m}.llega`), porCiento(llega), llega < 1 ? 'mal' : 'bien')] : []),
      ),
      ...(llega < 1
        ? [
            nota(
              t(`${m}.${papel === 'compra' ? 'noLlega' : c.siFalta ? 'compraFuera' : 'faltan'}`, {
                pais: nombrePais(con),
                n: Math.max(0, config.falla.aguanta - (c.malos ?? 0)),
              }),
            ),
          ]
        : []),
      el(
        'div',
        { class: 'gob__acciones contratos__opciones' },
        ...(papel === 'vende'
          ? [
              el('span', {}, t(`${m}.siFalta`)),
              ...([false, true] as const).map((compra) =>
                boton(
                  t(`${m}.${compra ? 'comprar' : 'multa'}`),
                  () => {
                    sonar('pestana');
                    mandar({ siFalta: { id: c.id, compra } });
                  },
                  {
                    class: 'boton boton--pequeno',
                    'aria-pressed': String((c.siFalta === 'comprar') === compra),
                    title: t(`${m}.${compra ? 'comprarAyuda' : 'multaAyuda'}`),
                    'data-foco': `falta-${c.id}-${compra}`,
                  },
                ),
              ),
            ]
          : []),
        boton(t(`${m}.romper`), () => void rompe(), {
          class: 'boton boton--pequeno contratos__romper',
          'data-foco': `rompe-${c.id}`,
        }),
      ),
    ];
  }
}

// ── Uno nuevo ──

function elNuevo(contexto: Contexto): HTMLElement {
  const { partida, pais, repintar } = contexto;
  const n = `${v}.nuevo`;
  const m = mirada;
  const buenos = queContratar(partida, pais, m.papel, 6);
  const bien = m.bien ?? buenos[0]?.bien ?? (m.papel === 'vende' ? 'alimentos' : 'petroleo');
  const suyos = conQuienContratar(partida, pais, { bien, papel: m.papel, anios: m.anios }, 6);
  const con = m.con ?? suyos[0]?.con ?? '';
  const elige = (cambios: Partial<Mirada>): void => {
    sonar('pestana');
    Object.assign(m, cambios);
    repintar();
  };
  const candidato = (
    que: string,
    dibujo: HTMLElement | SVGElement,
    texto: string,
    es: boolean,
    cambios: Partial<Mirada>,
    aparte?: string,
  ): HTMLElement => {
    const b = boton('', () => elige(cambios), {
      class: 'industria__candidato',
      'aria-pressed': String(es),
      'data-foco': que,
    });
    b.append(dibujo, el('span', {}, texto), ...(aparte ? [el('small', {}, aparte)] : []));
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'nuevo' },
    titulo(t(`${n}.titulo`)),
    nota(t(`${n}.nota`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.papel`) },
      ...PAPELES.map((papel) =>
        candidato(
          `papel-${papel}`,
          icono(papel === 'vende' ? 'exportar' : 'importar'),
          t(`${n}.${papel}`),
          papel === m.papel,
          { papel, bien: undefined, con: undefined, cantidad: undefined, precio: 0 },
        ),
      ),
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.producto`) },
      el('span', {}, t(`${n}.${m.papel === 'vende' ? 'sobra' : 'falta'}`)),
      ...buenos.map((x) =>
        candidato(
          `bien-${x.bien}`,
          icono(iconoBien(x.bien)),
          nombreBien(x.bien),
          x.bien === bien,
          { bien: x.bien, con: undefined, cantidad: undefined },
          dolares(x.vale),
        ),
      ),
    ),
    desplegable(
      t(`${n}.otroProducto`),
      'contrato-bien',
      BIENES.map((x): [string, string] => [x, nombreBien(x)]).sort((a, b) =>
        a[1].localeCompare(b[1], 'es'),
      ),
      bien,
      (x) => elige({ bien: x as Bien, con: undefined, cantidad: undefined }),
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.pais`) },
      el('span', {}, t(`${n}.paises.${m.papel}`)),
      ...(suyos.length ? [] : [el('small', {}, t(`${n}.nadie`))]),
      ...suyos.map((x) =>
        candidato(
          `con-${x.con}`,
          bandera(x.con),
          nombrePais(x.con),
          x.con === con,
          { con: x.con, cantidad: undefined },
          t(`${n}.interes`, { n: Math.round(x.p.interes) }),
        ),
      ),
    ),
    desplegable(
      t(`${n}.otroPais`),
      'contrato-pais',
      Object.keys(partida.paises)
        .filter((id) => id !== pais && conComercio(partida.paises[id]))
        .map((id): [string, string] => [id, nombrePais(id)])
        .sort((a, b) => a[1].localeCompare(b[1], 'es')),
      con,
      (id) => elige({ con: id, cantidad: undefined }),
    ),
    ...(con ? lasCondiciones(contexto, { con, bien, suyos, elige }) : []),
  );
}
/** Tres cifras, y nunca más de lo que se puede. */
const redonda = (n: number, maximo: number): number => {
  const x = Number(n.toPrecision(2));
  return x > maximo ? Math.max(0, Number((0.95 * maximo).toPrecision(2))) : x;
};
function lasCondiciones(
  contexto: Contexto,
  {
    con,
    bien,
    suyos,
    elige,
  }: { con: string; bien: Bien; suyos: Candidato[]; elige: (cambios: Partial<Mirada>) => void },
): HTMLElement[] {
  const { partida, pais, mandar } = contexto;
  const n = `${v}.nuevo`;
  const m = mirada;
  const hoy = precioDeHoy(partida, bien);
  const pide = (): PideContrato => ({
    con,
    bien,
    papel: m.papel,
    cantidad: m.cantidad ?? 0,
    precio: hoy * (1 + m.precio),
    anios: m.anios,
  });
  const antes = preverContrato(partida, pais, pide());
  const { maximo } = antes;
  if (m.cantidad === undefined || m.cantidad > maximo) {
    const suya = suyos.find((x) => x.con === con)?.cantidad;
    m.cantidad = redonda(suya ?? 0.1 * maximo, maximo);
  }
  const previsto = el('div', { class: 'industria__previsto', 'aria-live': 'polite' });
  const reparto = el('div', { class: 'contratos__reparto' });
  const pintar = (): void => {
    const p = preverContrato(partida, pais, pide());
    reparto.replaceChildren(...deDondeSale(p, m.papel, m.cantidad!, bien, con, pais));
    previsto.replaceChildren(...loPrevisto(contexto, pide(), p, mandar));
  };
  const cantidad = crearDeslizador({
    etiqueta: t(`${n}.cantidad`),
    min: 0,
    max: 200,
    valor: maximo > 0 ? Math.round((200 * m.cantidad) / maximo) : 0,
    formato: (x) => cantidadDeBien(bien, (maximo * x) / 200),
    alCambiar: (x) => {
      m.cantidad = Number(((maximo * x) / 200).toPrecision(3));
      if (m.cantidad > maximo) m.cantidad = maximo;
      pintar();
    },
  });
  const [min, max] = CAMBIO_DE_PRECIO;
  const precio = crearDeslizador({
    etiqueta: t(`${n}.precio`),
    min: 100 * min,
    max: 100 * max,
    paso: 0.5,
    valor: 100 * m.precio,
    formato: (x) => `${precioDeBien(bien, hoy * (1 + x / 100))} · ${frenteAlDeHoy(x / 100)}`,
    alCambiar: (x) => {
      m.precio = x / 100;
      pintar();
    },
  });
  cantidad.control.dataset.foco = 'contrato-cantidad';
  precio.control.dataset.foco = 'contrato-precio';
  pintar();
  return [
    ...(maximo > 0 ? [cantidad.elemento, reparto, precio.elemento] : []),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.anios`) },
      el('span', {}, t(`${n}.anios`)),
      ...ANIOS_DE_CONTRATO.map((x) =>
        boton(String(x), () => elige({ anios: x }), {
          class: 'industria__candidato',
          'aria-pressed': String(x === m.anios),
          'data-foco': `anios-${x}`,
        }),
      ),
    ),
    previsto,
  ];
}
/** De dónde sale lo que se vende: de lo que sobra, de lo que se gasta en casa o de lo que aún no se produce. */
function deDondeSale(
  p: PrevisionContrato,
  papel: Papel,
  cantidad: number,
  bien: Bien,
  con: string,
  pais: string,
): HTMLElement[] {
  const n = `${v}.nuevo.reparto`;
  const enCasa = Math.max(0, p.vendedor.hace - p.vendido - p.libre);
  const partes = [
    ['libre', p.libre],
    ['casa', enCasa],
    ['previsto', Math.max(0, p.maximo - p.libre - enCasa)],
  ] as const;
  const total = Math.max(1e-9, p.maximo);
  let resta = p.maximo;
  const barra = el(
    'div',
    { class: 'contratos__zonas', 'aria-hidden': 'true' },
    ...partes.map(([zona, x]) => {
      const ancho = Math.min(resta, x);
      resta -= ancho;
      const i = el('i', { 'data-zona': zona });
      i.style.setProperty('--n', String(ancho / total));
      return i;
    }),
    el('b', {}),
  );
  barra.style.setProperty('--en', String(Math.min(1, cantidad / total)));
  const suyo = { pais: nombrePais(papel === 'vende' ? pais : con) };
  return [
    barra,
    el(
      'ul',
      { class: 'contratos__leyenda' },
      ...partes
        .filter(([, x]) => x > 1e-6 * total)
        .map(([zona, x]) =>
          el(
            'li',
            { 'data-zona': zona, title: t(`${n}.${zona}Ayuda`, suyo) },
            t(`${n}.${zona}`),
            ' ',
            el('strong', {}, cantidadDeBien(bien, x)),
          ),
        ),
      ...(p.vendido > 0
        ? [
            el(
              'li',
              { 'data-zona': 'vendido' },
              t(`${n}.vendido`),
              ' ',
              el('strong', {}, cantidadDeBien(bien, p.vendido)),
            ),
          ]
        : []),
    ),
  ];
}
/** Un aviso si se vende más de lo que sobra. */
function avisoDeMas(papel: Papel, cantidad: number, p: PrevisionContrato): HTMLElement[] {
  if (papel !== 'vende' || cantidad <= p.libre * 1.001) return [];
  const { hace } = p.vendedor;
  return [
    nota(t(`${v}.nuevo.${cantidad + p.vendido > hace * 1.001 ? 'deMas' : 'deCasa'}`), {
      clase: 'contratos__aviso',
    }),
  ];
}
const textoDelNo = (p: PrevisionContrato): string =>
  t(`${v}.no.${p.no}`, {
    max: config.limites.cuantos,
    fecha: p.desde ? formatearFechaLarga(p.desde) : '',
  });
function loPrevisto(
  { partida, estado }: Contexto,
  pide: PideContrato,
  p: PrevisionContrato,
  mandar: Contexto['mandar'],
): HTMLElement[] {
  const n = `${v}.nuevo`;
  const { con, bien, papel } = pide;
  const acordado =
    p.no === 'ya' && partida.contratos?.some((c) => c.firma > partida.fecha && esDe(c, con, bien));
  const contesta =
    p.no === 'espera' && estado.comercio.ofertas?.some((o) => o.con === con && o.bien === bien);
  const barra = el(
    'div',
    {
      class: 'contratos__interes',
      'data-responde': p.responde,
      role: 'img',
      'aria-label': t(`${n}.interes`, { n: Math.round(p.interes) }),
    },
    el('i', {}),
  );
  barra.style.setProperty('--n', String(p.interes / 100));
  barra.style.setProperty('--firma', String(config.interes.firma / 100));
  return [
    el(
      'p',
      { class: 'inversores__quien' },
      bandera(con),
      ' ',
      el('strong', {}, nombrePais(con)),
      ' · ',
      t(`${v}.cuanto`, { cantidad: cantidadDeBien(bien, pide.cantidad), n: pide.anios }),
    ),
    cifras(
      cifra(t(`${v}.vale`), dolares(p.vale)),
      cifraDeGana((papel === 'vende' ? 1 : -1) * p.frente),
      papel === 'vende'
        ? cifra(t(`${n}.nuevas`), `+${dolares(p.nuevas)}`, 'bien', t(`${n}.nuevasAyuda`))
        : cifra(t(`${n}.cubre`), porCiento(p.cubre), 'bien', t(`${n}.cubreAyuda`)),
    ),
    ...avisoDeMas(papel, pide.cantidad, p),
    ...(famaDe(estado) < 0.9 ? [nota(t(`${n}.famaBaja`))] : []),
    el(
      'div',
      { class: 'contratos__respuesta', 'data-responde': p.responde },
      el('h5', {}, t(`${n}.responde`)),
      el('strong', {}, t(`${n}.respuestas.${p.responde}`)),
    ),
    barra,
    losMotivos(p),
    p.no
      ? nota(acordado ? t(`${n}.acordado`) : contesta ? t(`${n}.contraoferta`) : textoDelNo(p))
      : boton(
          t(`${n}.proponer`),
          () => {
            sonar(p.responde === 'si' ? 'firmaAcuerdo' : 'pestana');
            // (Se queda con ese país y ese producto a la vista, para ver lo que contesta.)
            Object.assign(mirada, { con, bien });
            mandar({ propone: pide });
          },
          { 'data-foco': 'contrato-proponer' },
        ),
  ];
}
const esDe = (c: Contrato, con: string, bien: Bien): boolean =>
  c.bien === bien && (c.vende === con || c.compra === con);
/** Lo que le interesa y lo que no. */
function losMotivos({ por }: PrevisionContrato): HTMLElement {
  return el(
    'ul',
    { class: 'empresas__factores comercio__razones' },
    ...INTERESES.filter((i) => i !== 'base' && Math.abs(por[i]) >= 0.5).map((i) => {
      const tono = por[i] < 0 ? 'mal' : 'bien';
      const barra = el('span', { class: 'empresas__barra', 'data-tono': tono }, el('i', {}));
      barra.style.setProperty('--n', String(Math.min(1, Math.abs(por[i]) / 30)));
      return el(
        'li',
        { 'data-razon': i, 'data-tono': tono },
        el('span', {}, t(`${v}.razones.${i}`)),
        barra,
        el('strong', {}, conSigno(Math.round(por[i]))),
      );
    }),
  );
}
