/**
 * El petróleo y el gas (Fase 47): lo que se gasta, de dónde sale y lo que cuesta; a quién se compra, por dónde entra
 * el gas, la reserva de emergencia, los yacimientos y a quién se vende. Es una parte de la pestaña «Energía».
 */
import { icono, type NombreIcono } from '../av/iconos';
import { dolares, enteros } from '../compartido/formato';
import { formatearMes } from '../compartido/fechas';
import { t } from '../i18n';
import {
  conCombustibles,
  contratosDe,
  diasGuardados,
  diasQueSeQuieren,
  enDolares,
  loQueCabe,
  loQueCompra,
  loQueVale,
  USOS_RESERVA,
  type Combustible,
  type Compras,
  type EstadoConCombustibles,
  type RitmoSacar,
  type UsoReserva,
} from '../sim/combustibles';
import { COMBUSTIBLES, plantasDe2010, type TipoCombustible } from '../sim/combustibles-2010';
import config from '../sim/config/combustibles.json';
import {
  cambioDeCombustible,
  clientesDe,
  comprasDe,
  condicionesDeCombustible,
  MAXIMO_CONTRATO,
  MAXIMO_DIAS,
  PASO_CONTRATO,
  quienPuedeVender,
  suerteAlBuscar,
  type CambioCombustible,
} from '../sim/decidir-combustibles';
import type { EstadoConEnergia } from '../sim/energia';
import { porRegiones } from '../sim/infraestructuras';
import { impedimentoNueva } from '../sim/obras-publicas';
import { esDeCombustible } from '../sim/obras-gas';
import type { EstadoPais } from '../sim/partida';
import { crearDeslizador } from './componentes/deslizador';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { conUnPaisQueVende } from './gasoducto-vista';
import {
  boton,
  botonesDePartes,
  cambioPorCiento,
  cifra,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { cantidadCombustible, porUnidad, teravatios } from './nombres-infraestructuras';
import { deAa, eleccion, nombreZona, redondo } from './obras-piezas';
import { pedirObra, tarjetaDeObra } from './obras-vista';
import type { OpcionesPanorama } from './panorama-infra';
import { laCarga, tabla } from './red-vista';

const v = 'juego.energia.combustibles';
type EstadoE = EstadoPais & EstadoConEnergia;
type EstadoC = EstadoPais & EstadoConCombustibles;
const ICONO: Readonly<Record<TipoCombustible, NombreIcono>> = { petroleo: 'barril', gas: 'gas' };

/** Lo que se mira y lo que se está probando. */
interface Mirada {
  partida: string;
  que: TipoCombustible;
  /** El país con el que se cambia el contrato, y la parte que se prueba. */
  vendedor?: string;
  parte?: number;
  dias?: number;
  uso?: UsoReserva;
  ritmo?: RitmoSacar;
  /** La obra que se prepara, y la región de la planta. */
  obra?: 'gasoductos' | 'regasificadoras';
  region?: string;
}
let mirada: Mirada = { partida: '', que: 'petroleo' };

/** Al llegar desde otra pantalla: qué combustible se enseña. */
export function mirarCombustible(partida: string, que: TipoCombustible): void {
  mirada = { partida, que };
}

export function losCombustibles(
  opciones: OpcionesPanorama,
  estadoE: EstadoE,
  repintar: () => void,
): HTMLElement[] {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id, que: 'petroleo' };
  if (!conCombustibles(estadoE)) return [nota(t('juego.energia.sinDatos'))];
  const estado = estadoE as EstadoC;
  const pais = partida.jugador.paisId;
  const { que } = mirada;
  const c = estado.energia.combustibles[que];
  const con: Contexto = { opciones, estado, pais, que, c, repintar };
  return [
    botonesDePartes(
      ICONO,
      que,
      { etiqueta: t(`${v}.cual`), de: (x) => t(`${v}.titulos.${x}`) },
      (nuevo) => {
        sonar('pestana');
        mirada = { partida: partida.id, que: nuevo };
        repintar();
      },
    ),
    laSituacion(con),
    ...(loQueCompra(c) > 0.05 ? [losVendedores(con)] : []),
    ...(que === 'gas' && loQueCompra(c) > 0.05 ? [porDondeEntra(con)] : []),
    ...(c.gasta > 0.05 ? [laReserva(con)] : []),
    losYacimientos(con),
    ...(c.saca > c.gasta ? losClientes(con) : []),
    nota(t(`${v}.comoFunciona`)),
    ...(opciones.verCombustibles
      ? [
          el(
            'div',
            { class: 'gob__acciones' },
            boton(t(`${v}.enElMapa`), opciones.verCombustibles, { 'data-foco': 'ver-flujos' }),
          ),
        ]
      : []),
  ];
}
interface Contexto {
  opciones: OpcionesPanorama;
  estado: EstadoC;
  pais: string;
  que: TipoCombustible;
  c: Combustible;
  repintar: () => void;
}

/** Aplicar lo que se prueba, o dejarlo como estaba. */
function losBotones(
  { opciones, que, repintar }: Contexto,
  cambio: CambioCombustible,
  foco: string,
  texto = t(`${v}.aplicar`),
): HTMLElement {
  const limpiar = (): void => {
    mirada = { partida: mirada.partida, que: mirada.que };
  };
  return el(
    'div',
    { class: 'gob__acciones' },
    boton(
      texto,
      () => {
        limpiar();
        sonar('presupuestoAprobado');
        opciones.decidir({ tipo: 'energia', accion: { combustible: que, cambio } });
        repintar();
      },
      { class: 'boton boton--principal', 'data-foco': `${foco}-aplicar` },
    ),
    boton(
      t('juego.leyPoblacion.deshacer'),
      () => {
        limpiar();
        sonar('pestana');
        repintar();
      },
      { 'data-foco': `${foco}-deshacer` },
    ),
  );
}

// ── Cómo está ──

function laSituacion({ opciones: { partida }, estado, que, c }: Contexto): HTMLElement {
  const { energia, economia } = estado;
  const mundo = partida.combustibles?.precio[que] ?? 1;
  const compra = loQueCompra(c);
  const vale = (twh: number): string =>
    t('juego.obras.alAnio', { n: dolares(loQueVale(que, twh, mundo) * economia.nivelPrecios) });
  const falta = c.falta / Math.max(1e-6, c.gasta);
  const produccion = Math.round(10000 * (energia.puestoCombustibles ?? 0)) / 100;
  const serie = (partida.combustibles?.serie ?? []).slice(-120);
  const [anio, mes] = partida.fecha.split('-').map(Number) as [number, number];
  const k = que === 'petroleo' ? 0 : 1;
  const cambia = c.precio - 1;
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.titulos.${que}`) },
    titulo(t(`${v}.titulos.${que}`)),
    ...(falta > 0.004
      ? [
          el(
            'p',
            { class: 'energia__falta', role: 'status' },
            icono(ICONO[que]),
            t(`${v}.falta`, { parte: porCiento(Math.max(0.01, falta)) }),
          ),
        ]
      : []),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.gasta`), cantidadCombustible(que, c.gasta)),
      cifra(t(`${v}.saca`), c.saca > 0.005 ? cantidadCombustible(que, c.saca) : '–'),
      ...(compra > 0.05
        ? [
            cifra(
              t(`${v}.compra`),
              porCiento(compra / Math.max(1e-6, c.gasta)),
              compra > 0.7 * c.gasta ? 'mal' : undefined,
            ),
            cifra(t(`${v}.cuesta`), vale(compra - c.falta)),
          ]
        : []),
      ...(c.vende > 0.05
        ? [
            cifra(t(`${v}.vende`), cantidadCombustible(que, c.vende)),
            cifra(t(`${v}.ingresa`), vale(c.vende), 'bien'),
          ]
        : []),
      cifra(
        t(`${v}.precio`),
        Math.abs(cambia) < 0.005
          ? porUnidad(que, enDolares(que, c.precio))
          : t('juego.energia.precio.desde2010', {
              precio: porUnidad(que, enDolares(que, c.precio)),
              cambio: cambioPorCiento(cambia),
            }),
        c.vende > 0.05 ? undefined : tonoDe(-Math.round(20 * cambia)),
      ),
      ...(Math.abs(produccion) >= 0.01
        ? [cifra(t(`${v}.produccion`), `${conSigno(produccion)} %`, tonoDe(produccion))]
        : []),
    ),
    ...(serie.length > 2
      ? [
          graficoLineas({
            titulo: t(`${v}.grafico.${que}`),
            alto: 170,
            series: [
              {
                nombre: t(`${v}.mundo`),
                puntos: serie.map((fila, i) => [
                  Math.round(1000 * (anio + (mes - 1 - (serie.length - 1 - i)) / 12)) / 1000,
                  Math.round(enDolares(que, fila[k])),
                ]),
              },
            ],
            formatoX: (x) => String(Math.floor(x + 0.001)),
            formatoY: (y) => `${enteros(y)} $`,
            desdeCero: false,
            etiquetas: false,
            animado: true,
          }),
        ]
      : []),
  );
}

// ── A quién se compra ──

function losVendedores(con: Contexto): HTMLElement {
  const { opciones, pais, que, c, repintar } = con;
  const { partida } = opciones;
  const hoy = comprasDe(partida, pais, que)!;
  const contratos = contratosDe(c, pais, que);
  const pide = loQueCompra(c);
  const elegir = (vendedor: string): void => {
    sonar('pestana');
    mirada =
      mirada.vendedor === vendedor
        ? { partida: partida.id, que }
        : { partida: partida.id, que, vendedor };
    repintar();
  };
  const filas = Object.entries(contratos)
    .sort((a, b) => b[1] - a[1])
    .map(([vendedor, parte]) => {
      const suyo = hoy.llega.find((l) => l.pais === vendedor);
      const llega = (suyo?.tubo ?? 0) + (suyo?.barco ?? 0);
      const mal = llega < 0.97 * parte * pide;
      const hasta = c.cortan?.[vendedor];
      return el(
        'tr',
        { 'data-vendedor': vendedor, 'data-elegida': mirada.vendedor === vendedor },
        el('th', { scope: 'row' }, nombrePais(vendedor)),
        el('td', {}, laParte(parte)),
        el('td', {}, cantidadCombustible(que, llega)),
        el(
          'td',
          { 'data-tono': mal ? 'mal' : 'bien' },
          hasta
            ? t(`${v}.vendedores.${hasta > '9000' ? 'cortado' : 'cortadoHasta'}`, {
                fecha: hasta > '9000' ? '' : formatearMes(hasta),
              })
            : t(`${v}.vendedores.${mal ? 'llegaMenos' : 'alDia'}`),
        ),
        el(
          'td',
          {},
          boton(t(`${v}.vendedores.cambiar`), () => elegir(vendedor), {
            'aria-pressed': String(mirada.vendedor === vendedor),
            'data-foco': `vendedor-${vendedor}`,
          }),
        ),
      );
    });
  const libre = Math.max(0, 1 - Object.values(contratos).reduce((t, n) => t + n, 0));
  const nuevos = quienPuedeVender(partida.paises, pais, que).filter((id) => !contratos[id]);
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.vendedores.titulo`) },
    titulo(t(`${v}.vendedores.titulo`)),
    tabla(
      ['pais', 'parte', 'llega', 'situacion', 'contrato'].map((x) =>
        t(`${v}.vendedores.columnas.${x}`),
      ),
      [
        ...filas,
        el(
          'tr',
          { 'data-vendedor': 'mercado' },
          el(
            'th',
            { scope: 'row' },
            t(`${v}.vendedores.mercado`),
            el(
              'small',
              {},
              t(`${v}.vendedores.masCaro`, {
                n: String(Math.round(100 * (config.tipos[que].mercado - 1))),
              }),
            ),
          ),
          el('td', {}, laParte(libre)),
          el('td', {}, hoy.mercado > 0.05 ? cantidadCombustible(que, hoy.mercado) : '–'),
          el(
            'td',
            hoy.falta > 0.005 * pide ? { 'data-tono': 'mal' } : {},
            hoy.falta > 0.005 * pide
              ? t(`${v}.vendedores.faltan`, { n: cantidadCombustible(que, hoy.falta) })
              : '–',
          ),
          el('td', {}),
        ),
      ],
    ),
    ...(nuevos.length > 0
      ? [
          el(
            'div',
            { class: 'obras__eleccion', role: 'group', 'aria-label': t(`${v}.vendedores.otros`) },
            el('span', {}, t(`${v}.vendedores.otros`)),
            ...nuevos.slice(0, 8).map((id) =>
              boton(nombrePais(id), () => elegir(id), {
                'aria-pressed': String(mirada.vendedor === id),
                'data-foco': `vendedor-${id}`,
              }),
            ),
          ),
        ]
      : []),
    ...(mirada.vendedor ? elContrato(con, mirada.vendedor, hoy) : []),
    nota(t(`${v}.vendedores.nota`)),
  );
}
function laParte(parte: number): HTMLElement {
  const barra = el('i', {});
  barra.style.setProperty('--parte', String(Math.min(1, parte)));
  return el('span', { class: 'red__carga combustible__parte' }, barra, porCiento(parte));
}

/** El contrato con un país: la parte que se le compra, y lo que cambia. */
function elContrato(
  con: Contexto,
  vendedor: string,
  hoy: Compras & { precio: number },
): HTMLElement[] {
  const {
    opciones: { partida },
    pais,
    que,
    c,
  } = con;
  const contratos = contratosDe(c, pais, que);
  const suya = contratos[vendedor] ?? 0;
  const otros = Object.entries(contratos).reduce((t, [id, n]) => t + (id === vendedor ? 0 : n), 0);
  const maximo = Math.max(suya, Math.min(MAXIMO_CONTRATO, 1 - otros));
  const cuerpo = el('div', { class: 'precio-luz__efecto', 'aria-live': 'polite' });
  const pintar = (): void => {
    const parte = mirada.parte ?? suya;
    const cambio: CambioCombustible = { compra: { a: vendedor, parte } };
    const valido = cambioDeCombustible(partida, pais, { combustible: que, cambio });
    if (!valido) {
      cuerpo.replaceChildren(
        ...(Math.abs(parte - suya) >= 0.005 ? [nota(t(`${v}.vendedores.noPuede`))] : []),
      );
      return;
    }
    const k = condicionesDeCombustible(partida, pais, { combustible: que, cambio })!;
    const tras = comprasDe(partida, pais, que, valido.compra)!;
    const cuanto = (x: Compras): number => {
      const suyo = x.llega.find((l) => l.pais === vendedor);
      return (suyo?.tubo ?? 0) + (suyo?.barco ?? 0);
    };
    cuerpo.replaceChildren(
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(
          t(`${v}.vendedores.deEse`, { pais: nombrePais(vendedor) }),
          deAa(cantidadCombustible(que, cuanto(hoy)), cantidadCombustible(que, cuanto(tras))),
        ),
        cifra(
          t(`${v}.vendedores.enMercado`),
          deAa(cantidadCombustible(que, hoy.mercado), cantidadCombustible(que, tras.mercado)),
          tonoDe(redondo(hoy.mercado - tras.mercado)),
        ),
        ...(hoy.falta + tras.falta > 0.05
          ? [
              cifra(
                t(`${v}.vendedores.faltara`),
                deAa(cantidadCombustible(que, hoy.falta), cantidadCombustible(que, tras.falta)),
                tonoDe(redondo(hoy.falta - tras.falta)),
              ),
            ]
          : []),
        cifra(
          t(`${v}.precio`),
          deAa(enteros(enDolares(que, hoy.precio)), porUnidad(que, enDolares(que, tras.precio))),
          tonoDe(redondo(100 * (hoy.precio - tras.precio))),
        ),
        ...(k.coste ? [cifra(t(`${v}.vendedores.romper`), dolares(k.coste), 'mal')] : []),
      ),
      losBotones(con, cambio, 'contrato'),
    );
  };
  const { elemento, control } = crearDeslizador({
    etiqueta: t(`${v}.vendedores.cuanto`, { pais: nombrePais(vendedor) }),
    min: 0,
    max: Math.round(100 * maximo),
    paso: Math.round(100 * PASO_CONTRATO),
    valor: Math.round(100 * (mirada.parte ?? suya)),
    formato: (n) => porCiento(n / 100),
    alCambiar: (n) => {
      mirada.parte = n / 100;
      pintar();
    },
  });
  control.dataset.foco = 'contrato-parte';
  pintar();
  return [
    el('h4', { class: 'infra__elegida' }, icono(ICONO[que]), nombrePais(vendedor)),
    elemento,
    cuerpo,
  ];
}

// ── Por dónde entra el gas ──

function porDondeEntra({ opciones, estado, pais, que, repintar }: Contexto): HTMLElement {
  const { partida } = opciones;
  const hoy = comprasDe(partida, pais, que)!;
  const { tubos, barcos } = loQueCabe(estado, pais);
  const enBarco = hoy.llega.reduce((t, l) => t + l.barco, 0);
  const obras = estado.infraestructuras.obras.filter((x) => esDeCombustible(x.tipo));
  const preparar = (obra: 'gasoductos' | 'regasificadoras'): void => {
    sonar('pestana');
    mirada = {
      partida: partida.id,
      que,
      ...(mirada.obra === obra ? {} : { obra }),
    };
    repintar();
  };
  const fila = (id: string, nombre: string, cabe: number, pasa: number): HTMLElement =>
    el(
      'tr',
      { 'data-entra': id },
      el('th', { scope: 'row' }, nombre),
      el('td', {}, teravatios(cabe)),
      el('td', {}, teravatios(pasa)),
      el('td', {}, laCarga(Math.min(1, pasa / Math.max(1e-6, cabe)))),
    );
  const hayPlantas = (plantasDe2010(pais) ?? []).some((n) => n > 0);
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.entra.titulo`) },
    titulo(t(`${v}.entra.titulo`)),
    tabla(
      ['camino', 'cabe', 'pasa', 'carga'].map((x) => t(`${v}.entra.columnas.${x}`)),
      [
        ...Object.entries(tubos)
          .filter(([, cabe]) => cabe > 0.05)
          .sort((a, b) => b[1] - a[1])
          .map(([otro, cabe]) =>
            fila(
              otro,
              t(`${v}.entra.gasoducto`, { pais: nombrePais(otro) }),
              cabe,
              hoy.llega.find((l) => l.pais === otro)?.tubo ?? 0,
            ),
          ),
        fila('barcos', t(`${v}.entra.${hayPlantas ? 'plantas' : 'pocos'}`), barcos, enBarco),
      ],
    ),
    ...obras.map((x) => tarjetaDeObra(opciones, estado, x, repintar)),
    el(
      'div',
      { class: 'gob__acciones' },
      ...(['gasoductos', 'regasificadoras'] as const).map((obra) =>
        boton(t(`${v}.entra.nueva.${obra}`), () => preparar(obra), {
          'aria-pressed': String(mirada.obra === obra),
          'data-foco': `entra-${obra}`,
        }),
      ),
    ),
    ...(mirada.obra === 'gasoductos' ? conUnPaisQueVende(opciones, estado, null, repintar) : []),
    ...(mirada.obra === 'regasificadoras' ? unaPlanta(opciones, estado, repintar) : []),
    nota(t(`${v}.entra.nota`)),
  );
}
/** Una planta para descargar barcos: en qué región con mar. */
function unaPlanta(
  opciones: OpcionesPanorama,
  estado: EstadoC,
  repintar: () => void,
): HTMLElement[] {
  const costa = porRegiones(estado, 'regasificadoras').filter(
    (r) => impedimentoNueva(estado, 'regasificadoras', r.region) !== 'sinMar',
  );
  if (costa.length === 0) return [nota(t(`${v}.entra.sinMar`))];
  const elegida = costa.find((r) => r.region === mirada.region) ?? costa[0]!;
  return [
    ...(costa.length > 1
      ? [
          eleccion(
            t(`${v}.entra.region`),
            costa.map((r) => r.region),
            elegida.region,
            (r) => nombreZona(r, opciones.partida),
            (region) => {
              mirada = { ...mirada, region };
              repintar();
            },
          ),
        ]
      : []),
    ...pedirObra(opciones, estado, 'regasificadoras', elegida, repintar),
  ];
}

// ── La reserva ──

function laReserva(con: Contexto): HTMLElement {
  const { opciones, pais, que, c, repintar } = con;
  const { partida } = opciones;
  const hay = Math.round(diasGuardados(c));
  const quiere = Math.round(diasQueSeQuieren(c, pais, que));
  const uso = mirada.uso ?? c.uso ?? 'siFalta';
  const cuerpo = el('div', { class: 'precio-luz__efecto', 'aria-live': 'polite' });
  const pintar = (): void => {
    const cambio: CambioCombustible = {
      ...(mirada.dias === undefined ? {} : { dias: mirada.dias }),
      ...(mirada.uso === undefined ? {} : { uso: mirada.uso }),
    };
    const k = condicionesDeCombustible(partida, pais, { combustible: que, cambio });
    if (!k) {
      cuerpo.replaceChildren();
      return;
    }
    cuerpo.replaceChildren(
      el(
        'ul',
        { class: 'gob__cifras' },
        ...(k.reserva
          ? [
              cifra(
                t(`${v}.reserva.${k.reserva > 0 ? 'llenar' : 'vaciar'}`),
                dolares(Math.abs(k.reserva)),
                k.reserva > 0 ? 'mal' : 'bien',
              ),
            ]
          : []),
        ...(k.tener
          ? [
              cifra(
                t(`${v}.reserva.tener`),
                t('juego.obras.alAnio', {
                  n: `${k.tener > 0 ? '+' : '−'}${dolares(Math.abs(k.tener))}`,
                }),
                tonoDe(-k.tener),
              ),
            ]
          : []),
      ),
      losBotones(con, cambio, 'reserva'),
    );
  };
  const { elemento, control } = crearDeslizador({
    etiqueta: t(`${v}.reserva.dias`),
    min: 0,
    max: MAXIMO_DIAS,
    paso: 5,
    valor: mirada.dias ?? quiere,
    formato: (n) => t('juego.energia.precio.dias', { n: String(n) }),
    alCambiar: (n) => {
      mirada.dias = n;
      pintar();
    },
  });
  control.dataset.foco = 'reserva-dias';
  pintar();
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.reserva.titulo`) },
    titulo(t(`${v}.reserva.titulo`)),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(
        t(`${v}.reserva.hay`),
        t('juego.energia.precio.dias', { n: String(hay) }),
        hay >= 60 ? 'bien' : hay < 15 && loQueCompra(c) > 0.3 * c.gasta ? 'mal' : undefined,
      ),
      cifra(t(`${v}.reserva.guarda`), cantidadCombustible(que, c.guarda, true)),
    ),
    eleccion(
      t(`${v}.reserva.uso`),
      USOS_RESERVA,
      uso,
      (x) => t(`${v}.reserva.usos.${x}`),
      (x) => {
        if (x === (c.uso ?? 'siFalta')) delete mirada.uso;
        else mirada.uso = x;
        repintar();
      },
    ),
    nota(t(`${v}.reserva.notas.${uso}`)),
    ...(uso === 'vender' ? [] : [elemento]),
    cuerpo,
  );
}

// ── Los yacimientos ──

const RITMOS = { '-1': 'menos', '0': 'normal', '1': 'mas' } as const;
function losYacimientos(con: Contexto): HTMLElement {
  const { opciones, pais, que, c, repintar } = con;
  const { partida } = opciones;
  const quedan = c.reservas / Math.max(1e-6, c.saca);
  const hoy = String(c.ritmo ?? 0) as keyof typeof RITMOS;
  const ritmo = mirada.ritmo === undefined ? hoy : (String(mirada.ritmo) as keyof typeof RITMOS);
  const buscar = condicionesDeCombustible(partida, pais, {
    combustible: que,
    cambio: { busca: true },
  });
  const parado = c.paro && c.paro.hasta > partida.fecha ? c.paro : null;
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.yacimientos.titulo`) },
    titulo(t(`${v}.yacimientos.titulo`)),
    ...(parado
      ? [
          el(
            'p',
            { class: 'energia__falta', role: 'status' },
            icono('petroleo'),
            t(`${v}.yacimientos.paro`, {
              parte: porCiento(parado.parte),
              fecha: formatearMes(parado.hasta),
            }),
          ),
        ]
      : []),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(
        t(`${v}.yacimientos.quedan`),
        c.reservas > 0.5 ? cantidadCombustible(que, c.reservas, true) : '–',
      ),
      ...(c.saca > 0.5
        ? [
            cifra(
              t(`${v}.yacimientos.duran`),
              t(`${v}.yacimientos.anios`, { n: enteros(quedan) }),
              quedan < 10 ? 'mal' : quedan > 40 ? 'bien' : undefined,
            ),
          ]
        : []),
    ),
    ...(c.saca > 0.5
      ? [
          eleccion(
            t(`${v}.yacimientos.ritmo`),
            ['-1', '0', '1'] as const,
            ritmo,
            (x) => t(`${v}.yacimientos.ritmos.${RITMOS[x]}`),
            (x) => {
              if (x === hoy) delete mirada.ritmo;
              else mirada.ritmo = Number(x) as RitmoSacar;
              repintar();
            },
          ),
          nota(
            t(`${v}.yacimientos.notas.${RITMOS[ritmo]}`, {
              n: String(Math.round(100 * Math.abs(config.sacar.ritmo[Number(ritmo) + 1]! - 1))),
            }),
          ),
          ...(mirada.ritmo === undefined
            ? []
            : [losBotones(con, { ritmo: mirada.ritmo }, 'ritmo')]),
        ]
      : []),
    c.busca
      ? nota(t(`${v}.yacimientos.buscando`, { fecha: formatearMes(c.busca) }))
      : el(
          'div',
          { class: 'gob__acciones combustible__buscar' },
          boton(
            t(`${v}.yacimientos.buscar`, { coste: dolares(buscar?.coste ?? 0) }),
            () => {
              sonar('buscaYacimiento');
              opciones.decidir({
                tipo: 'energia',
                accion: { combustible: que, cambio: { busca: true } },
              });
              repintar();
            },
            { 'data-foco': 'yacimientos-buscar' },
          ),
          el(
            'small',
            {},
            t(`${v}.yacimientos.suerte`, {
              parte: porCiento(suerteAlBuscar(c)),
              meses: String(config.buscar.meses),
            }),
          ),
        ),
  );
}

// ── A quién se vende ──

function losClientes({ opciones, estado, pais, que, repintar }: Contexto): HTMLElement[] {
  const { partida } = opciones;
  const clientes = clientesDe(partida.paises, pais, que);
  if (clientes.length === 0) return [];
  const mundo = partida.combustibles?.precio[que] ?? 1;
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.clientes.titulo`) },
      titulo(t(`${v}.clientes.titulo`), clientes.length),
      tabla(
        ['pais', 'compra', 'vale', 'depende', 'venta'].map((x) => t(`${v}.clientes.columnas.${x}`)),
        clientes.slice(0, 12).map(({ pais: a, twh, parte, cortado }) =>
          el(
            'tr',
            { 'data-cliente': a },
            el('th', { scope: 'row' }, nombrePais(a)),
            el('td', {}, cantidadCombustible(que, twh)),
            el('td', {}, dolares(loQueVale(que, twh, mundo) * estado.economia.nivelPrecios)),
            el('td', {}, laParte(parte)),
            el(
              'td',
              {},
              boton(
                t(`${v}.clientes.${cortado ? 'volver' : 'cortar'}`),
                () => {
                  sonar(cortado ? 'vuelveSuministro' : 'corteSuministro');
                  opciones.decidir({
                    tipo: 'energia',
                    accion: { combustible: que, cambio: { corta: { a, si: !cortado } } },
                  });
                  repintar();
                },
                { 'data-foco': `cliente-${a}` },
              ),
            ),
          ),
        ),
      ),
      nota(t(`${v}.clientes.nota`)),
    ),
  ];
}

/** Si hay algo de esto en el país. */
export const hayCombustibles = (estado: EstadoE): boolean =>
  conCombustibles(estado) &&
  COMBUSTIBLES.some((que) => {
    const c = estado.energia.combustibles![que];
    return c.gasta > 0.05 || c.saca > 0.05;
  });
