/**
 * Política › Infraestructuras › Vivienda (Fase 49), y lo mismo en el Ministerio de Vivienda: lo que cuesta vivir en
 * cada región y la vivienda pública que se construye o se vende, lo que se decide sobre el alquiler, y las personas
 * sin hogar.
 */
import { icono, type NombreIcono } from '../av/iconos';
import type { Efecto } from '../av/sonido';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import {
  cambioDeVivienda,
  condicionesDeVivienda,
  fotoDeVivienda,
  nivelesDe,
  preverVivienda,
  type AccionVivienda,
  type CambioVivienda,
  type NormaVivienda,
  type PrevisionVivienda,
} from '../sim/decidir-vivienda';
import { habitantes } from '../sim/demografia';
import { porRegiones } from '../sim/infraestructuras';
import type { EstadoPais } from '../sim/partida';
import {
  condicionesDeVenta,
  conVivienda,
  losQueAlquilan,
  TECHOS,
  viviendaPorRegiones,
  type ConVivienda,
  type NivelVivienda,
  type Techo,
  type ViviendaRegion,
} from '../sim/vivienda';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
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
import { conSigno } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { eleccion, nombreZona, redondo } from './obras-piezas';
import { pedirObra, prepararObraNueva, tarjetaDeObra } from './obras-vista';
import type { OpcionesPanorama } from './panorama-infra';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { elementoDeMinisterio } from './secciones';
import { aplicarODeshacer, celda, elMapa, tablaRegional } from './tabla-regional';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/internet.css';
import './estilos/vivienda-agua.css';

const v = 'juego.vivienda';
const ANIOS = [2, 5, 10, 20] as const;
type EstadoV = EstadoPais & ConVivienda;

const PARTES = {
  regiones: 'regiones',
  alquiler: 'vivienda',
  techo: 'sin-techo',
} as const satisfies Record<string, NombreIcono>;
export type ParteVivienda = keyof typeof PARTES;
const QUE_VER = ['alquiler', 'sube', 'faltan'] as const;
const VENTAS = [0.1, 0.25, 0.5] as const;

/** Lo que se mira y lo que se está probando antes de aplicarlo. */
interface Mirada {
  partida: string;
  parte: ParteVivienda;
  ver: (typeof QUE_VER)[number];
  region?: string;
  hacer: 'construir' | 'vender';
  vende: number;
  prueba: CambioVivienda;
}
const nueva = (partida: string): Mirada => ({
  partida,
  parte: 'regiones',
  ver: 'alquiler',
  hacer: 'construir',
  vende: VENTAS[0],
  prueba: {},
});
let mirada = nueva('');

export interface OpcionesVivienda extends OpcionesPanorama {
  /** En el ministerio no hace falta el camino al ministerio. */
  enElMinisterio?: boolean;
}
interface Contexto {
  opciones: OpcionesVivienda;
  estado: EstadoV;
  repintar: () => void;
  mandar: (accion: AccionVivienda, sonido?: Efecto) => void;
}

export function vistaVivienda(opciones: OpcionesVivienda): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) {
    mirada = nueva(partida.id);
    prepararObraNueva();
  }
  const vista = crearVista('banco poblacion infra energia internet casas', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conVivienda(estado)) {
      elemento.replaceChildren(nota(t(`${v}.sinDatos`)));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const contexto: Contexto = {
      opciones,
      estado,
      repintar,
      mandar: (accion, sonido = 'presupuestoAprobado') => {
        sonar(sonido);
        opciones.decidir({ tipo: 'vivienda', accion });
        repintar();
      },
    };
    elemento.replaceChildren(
      lasCifras(estado),
      botonesDePartes(
        PARTES,
        mirada.parte,
        { etiqueta: t(`${v}.partes.titulo`), de: (x) => t(`${v}.partes.${x}`) },
        (parte) => {
          sonar('pestana');
          mirada = { ...mirada, parte, prueba: {} };
          repintar();
        },
      ),
      ...{ regiones: lasRegiones, alquiler: elAlquiler, techo: elTecho }[mirada.parte](contexto),
      ...(opciones.enElMinisterio
        ? []
        : [
            el(
              'div',
              { class: 'gob__acciones' },
              el(
                'button',
                {
                  type: 'button',
                  class: 'boton',
                  'data-ir': `${elementoDeMinisterio('vivienda')}/infraestructuras`,
                },
                t('juego.obras.panorama.alMinisterio', {
                  ministerio: nombreMinisterio('vivienda'),
                }),
              ),
            ),
          ]),
    );
  });
  return vista;
}

// ── Lo principal ──

const alAnio = (n: number): string => t('juego.internet.alAnio', { n: dolares(n) });
const conDecimal = (n: number): string => `${redondo(100 * n)} %`.replace('.', ',');
const signoDolares = (n: number): string => (n > 0 ? `+${dolares(n)}` : dolares(n));

function lasCifras(estado: EstadoV): HTMLElement {
  const { vivienda: casas, demografia } = estado;
  const foto = fotoDeVivienda(estado);
  const cambia = foto.alquiler / Math.max(0.01, casas.base.alquiler) - 1;
  const popularidad = redondo(foto.popularidad);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.alquiler`), conDecimal(foto.alquiler)),
    cifra(
      t(`${v}.desde2010`),
      Math.abs(cambia) < 0.005 ? t('juego.internet.igual') : cambioPorCiento(cambia),
      Math.abs(cambia) < 0.005 ? undefined : tonoDe(-cambia),
    ),
    cifra(t(`${v}.alquilan`), porCiento(losQueAlquilan(estado))),
    cifra(
      t(`${v}.${foto.faltan >= 0 ? 'faltan' : 'sobran'}`),
      enteros(Math.abs(foto.faltan)),
      foto.faltan > 0 ? 'mal' : undefined,
    ),
    cifra(t(`${v}.publicas`), enteros(foto.publicas)),
    cifra(
      t(`${v}.sinHogar`),
      t(`${v}.porDiezMil`, {
        n: enteros(foto.sinHogar),
        tasa: String(redondo((1e4 * foto.sinHogar) / habitantes(demografia))).replace('.', ','),
      }),
    ),
    ...(foto.gasto
      ? [
          cifra(
            t(`juego.internet.${foto.gasto > 0 ? 'gasto' : 'ingreso'}`),
            alAnio(Math.abs(foto.gasto)),
            tonoDe(-foto.gasto),
          ),
        ]
      : []),
    ...(popularidad
      ? [cifra(t(`${v}.popularidadAnio`), conSigno(popularidad), tonoDe(popularidad))]
      : []),
  );
}

// ── Por regiones ──

function lasRegiones(contexto: Contexto): HTMLElement[] {
  const { opciones, estado, repintar } = contexto;
  const filas = viviendaPorRegiones(estado);
  const cambio = (z: ViviendaRegion): number => z.alquiler / Math.max(0.01, z.de2010) - 1;
  const valor = {
    alquiler: (z: ViviendaRegion) => 100 * z.alquiler,
    sube: (z: ViviendaRegion) => 100 * cambio(z),
    faltan: (z: ViviendaRegion) => (100 * z.faltan) / Math.max(1, z.hogares),
  }[mirada.ver];
  const texto = {
    alquiler: (n: number) => conDecimal(n / 100),
    sube: (n: number) => t('juego.internet.desde2010', { n: cambioPorCiento(n / 100) }),
    faltan: (n: number) =>
      t(`${v}.regiones.${n >= 0 ? 'faltanDe100' : 'sobranDe100'}`, {
        n: String(redondo(Math.abs(n))).replace('.', ','),
      }),
  }[mirada.ver];
  const elegir = (region: string): void => {
    if (mirada.region === region) delete mirada.region;
    else {
      mirada.region = region;
      prepararObraNueva();
    }
    repintar();
  };
  const [unica] = filas;
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.regiones.titulo`) },
      titulo(t(`${v}.regiones.titulo`)),
      ...(filas.length === 1 && unica
        ? enUnaRegion(contexto, unica)
        : [
            eleccion(
              t(`${v}.regiones.ver.titulo`),
              QUE_VER,
              mirada.ver,
              (x) => t(`${v}.regiones.ver.${x}`),
              (x) => {
                mirada.ver = x;
                repintar();
              },
            ),
            ...elMapa(opciones.lugares, repintar, {
              que: mirada.ver,
              reparte: 4,
              valores: Object.fromEntries(filas.map((z) => [z.region, valor(z)])),
              texto,
              elegida: mirada.region,
              alElegir: elegir,
            }),
            ...(opciones.verEnElMapa
              ? [
                  el(
                    'div',
                    { class: 'gob__acciones' },
                    boton(t('juego.internet.cobertura.enElMapa'), opciones.verEnElMapa, {
                      'data-foco': 'vivienda-mapa',
                    }),
                  ),
                ]
              : []),
            tablaRegional({
              partida: opciones.partida,
              v: `${v}.regiones`,
              columnas: ['alquiler', 'alMes', 'sube', 'faltan', 'publicas'].map((x) =>
                t(`${v}.regiones.${x}`),
              ),
              sobra: [2],
              filas: [...filas].sort((a, b) => b.alquiler - a.alquiler),
              celdas: (z) => [
                conDecimal(z.alquiler),
                dolares(z.alMes),
                celda(
                  Math.abs(cambio(z)) < 0.005 ? '—' : cambioPorCiento(cambio(z)),
                  Math.abs(cambio(z)) < 0.005 ? undefined : tonoDe(-cambio(z)),
                ),
                celda(
                  z.faltan > 0 ? enteros(Math.round(z.faltan)) : '—',
                  z.faltan > 0.02 * z.hogares ? 'mal' : undefined,
                ),
                enteros(z.publicas),
              ],
              elegida: mirada.region,
              alElegir: elegir,
              detalle: (z) => enUnaRegion(contexto, z),
            }),
          ]),
      nota(t(`${v}.comoFunciona`)),
    ),
  ];
}
/** Construir vivienda pública en una región, o vender la que hay. */
function enUnaRegion(contexto: Contexto, z: ViviendaRegion): HTMLElement[] {
  const { opciones, estado, repintar } = contexto;
  const suya = porRegiones(estado, 'viviendas').find((r) => r.region === z.region);
  if (!suya) return [];
  const sePuedeVender = z.publicas >= 1;
  const hacer = sePuedeVender ? mirada.hacer : 'construir';
  return [
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(
        t(`${v}.regiones.hasta`),
        conDecimal(z.hasta),
        tonoDe(redondo(1000 * (z.alquiler - z.hasta))),
      ),
      cifra(t(`${v}.regiones.alMes`), dolares(z.alMes)),
      cifra(t(`${v}.regiones.compra`), dolares(z.compra)),
      cifra(t(`${v}.regiones.hogares`), enteros(Math.round(z.hogares))),
      cifra(t(`${v}.regiones.hay`), enteros(Math.round(z.hay))),
    ),
    ...(sePuedeVender
      ? [
          eleccion(
            t(`${v}.regiones.hacer.titulo`),
            ['construir', 'vender'] as const,
            hacer,
            (x) => t(`${v}.regiones.hacer.${x}`),
            (x) => {
              mirada.hacer = x;
              repintar();
            },
          ),
        ]
      : []),
    ...(hacer === 'vender'
      ? laVenta(contexto, z)
      : suya.obra
        ? [tarjetaDeObra(opciones, estado, suya.obra, repintar, { conRegion: false })]
        : pedirObra(opciones, estado, 'viviendas', suya, repintar)),
  ];
}
function laVenta(
  { estado, repintar, mandar, opciones }: Contexto,
  z: ViviendaRegion,
): HTMLElement[] {
  const c = condicionesDeVenta(estado, z.region, mirada.vende);
  return [
    el(
      'div',
      { class: 'obras__pedido' },
      eleccion(
        t(`${v}.venta.parte`),
        VENTAS.map(String),
        String(mirada.vende),
        (x) => porCiento(Number(x)),
        (x) => {
          mirada.vende = Number(x);
          repintar();
        },
      ),
      el(
        'ul',
        { class: 'gob__cifras', 'aria-live': 'polite' },
        cifra(t(`${v}.venta.cuantas`), enteros(c.cuantas)),
        cifra(t(`${v}.venta.ingreso`), dolares(c.ingreso), 'bien'),
        cifra(t(`${v}.venta.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad)),
      ),
      nota(t(`${v}.venta.nota`)),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${v}.venta.vender`, { region: nombreZona(z.region, opciones.partida) }),
          () => mandar({ vende: { region: z.region, parte: mirada.vende } }, 'accionRetirada'),
          { class: 'boton boton--principal', 'data-foco': 'vivienda-vender' },
        ),
      ),
    ),
  ];
}

// ── Lo que se decide ──

const FILAS: Record<string, FilaDeAnios<PrevisionVivienda>> = {
  alquiler: ['alquiler', (p) => 100 * p.alquiler, (n) => conDecimal(n / 100), -1, 0.05],
  faltan: ['faltan', (p) => p.faltan, (n) => enteros(Math.round(n)), -1, 500],
  construyen: ['construyen', (p) => p.construyen, (n) => enteros(Math.round(n)), 1, 100],
  sinHogar: ['sinHogar', (p) => p.sinHogar, (n) => enteros(Math.round(n)), -1, 50],
  calle: ['calle', (p) => p.calle, (n) => enteros(Math.round(n)), -1, 50],
  comercio: [
    'comercio',
    (p) => 100 * p.comercio,
    (n) => (Math.abs(n) < 0.05 ? '—' : `${conSigno(redondo(n))} %`),
    1,
    0.05,
  ],
  gasto: ['gasto', (p) => p.gasto, (n) => (n ? signoDolares(n) : '—'), -1, 1e6],
};
const probar = ({ repintar }: Contexto, cambio: CambioVivienda): void => {
  mirada.prueba = { ...mirada.prueba, ...cambio };
  repintar();
};
function laPrevision(
  { estado, opciones: { partida } }: Contexto,
  cambio: CambioVivienda | null,
  filas: readonly (keyof typeof FILAS)[],
): HTMLElement[] {
  const iguales = preverVivienda(estado, null, ANIOS, partida.fecha);
  return [
    el('h4', {}, t(`${v}.prevision.${cambio ? 'conCambio' : 'titulo'}`)),
    tablaDeAnios({
      v: `${v}.prevision`,
      anios: ANIOS,
      filas: filas.map((k) => FILAS[k]!),
      hoy: fotoDeVivienda(estado),
      previstos: cambio ? preverVivienda(estado, cambio, ANIOS, partida.fecha) : iguales,
      iguales: cambio ? iguales : null,
    }),
  ];
}
function paraAplicar(contexto: Contexto, cambio: CambioVivienda | null): HTMLElement[] {
  if (!cambio) return [];
  const { estado, repintar, mandar } = contexto;
  const c = condicionesDeVivienda(estado, cambio);
  return [
    el(
      'ul',
      { class: 'gob__cifras', 'aria-live': 'polite' },
      ...(c.alAnio
        ? [cifra(t('juego.internet.cambiaGasto'), signoDolares(c.alAnio), tonoDe(-c.alAnio))]
        : []),
      ...(c.confianza
        ? [cifra(t('juego.internet.confianza'), conSigno(c.confianza), tonoDe(c.confianza))]
        : []),
      cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
    ),
    aplicarODeshacer(
      'vivienda',
      () => {
        const { prueba } = mirada;
        mirada.prueba = {};
        mandar({ cambio: prueba });
      },
      () => {
        mirada.prueba = {};
        repintar();
      },
    ),
  ];
}
/** Una norma, con lo que hace el nivel elegido. */
function unaNorma(contexto: Contexto, norma: NormaVivienda): HTMLElement {
  const hoy = contexto.estado.vivienda[norma] ?? 0;
  const nivel = mirada.prueba[norma] ?? hoy;
  return el(
    'div',
    { class: 'casas__norma', 'data-norma': norma },
    eleccion(
      t(`${v}.normas.${norma}.titulo`),
      nivelesDe(norma).map(String),
      String(nivel),
      (x) => t(`${v}.normas.${norma}.${x}.nombre`),
      (x) => probar(contexto, { [norma]: Number(x) as NivelVivienda }),
    ),
    nota(t(`${v}.normas.${norma}.${nivel}.texto`)),
  );
}
function elAlquiler(contexto: Contexto): HTMLElement[] {
  const cambio = cambioDeVivienda(contexto.estado, mirada.prueba);
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.normas.titulo`) },
      titulo(t(`${v}.normas.titulo`)),
      el(
        'div',
        { class: 'casas__normas' },
        ...(['limite', 'ayuda', 'turismo', 'suelo'] as const).map((k) => unaNorma(contexto, k)),
      ),
      ...paraAplicar(contexto, cambio),
      ...laPrevision(contexto, cambio, [
        'alquiler',
        'faltan',
        'construyen',
        'sinHogar',
        'comercio',
        'gasto',
      ]),
      nota(t(`${v}.normas.nota`)),
    ),
  ];
}

// ── Las personas sin hogar ──

const ICONO_TECHO: Readonly<Record<Techo, NombreIcono>> = {
  nada: 'sin-techo',
  albergues: 'edificio',
  vivienda: 'vivienda-publica',
};
function elTecho(contexto: Contexto): HTMLElement[] {
  const { estado, opciones, mandar } = contexto;
  const { vivienda: casas } = estado;
  const iguales = preverVivienda(estado, null, ANIOS, opciones.partida.fecha);
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.techo.titulo`) },
      titulo(t(`${v}.techo.titulo`)),
      nota(t(`${v}.techo.explica`)),
      el(
        'ul',
        { class: 'internet__salidas casas__techos' },
        ...TECHOS.map((techo) => {
          const suyo = techo === casas.techo;
          const cambio = suyo ? null : { techo };
          const c = cambio && condicionesDeVivienda(estado, cambio);
          const en = (
            cambio ? preverVivienda(estado, cambio, ANIOS, opciones.partida.fecha) : iguales
          )[2]!;
          return el(
            'li',
            { 'data-techo': techo, ...(suyo ? { 'data-elegida': '' } : {}) },
            el(
              'h4',
              { class: 'gob__titulo' },
              icono(ICONO_TECHO[techo]),
              t(`${v}.techo.${techo}.nombre`),
            ),
            nota(t(`${v}.techo.${techo}.texto`)),
            el(
              'ul',
              { class: 'gob__cifras' },
              cifra(
                t(`${v}.techo.enDiez`),
                enteros(en.sinHogar),
                cambio ? tonoDe(iguales[2]!.sinHogar - en.sinHogar) : undefined,
              ),
              cifra(
                t(`${v}.techo.calle`),
                enteros(en.calle),
                cambio ? tonoDe(iguales[2]!.calle - en.calle) : undefined,
              ),
              ...(c?.alAnio
                ? [
                    cifra(
                      t('juego.internet.cambiaGasto'),
                      signoDolares(c.alAnio),
                      tonoDe(-c.alAnio),
                    ),
                  ]
                : []),
              ...(c
                ? [
                    cifra(
                      t('juego.internet.popularidad'),
                      conSigno(c.popularidad),
                      tonoDe(c.popularidad),
                    ),
                  ]
                : []),
            ),
            suyo
              ? el('p', { class: 'casas__suyo' }, t(`${v}.techo.enVigor`))
              : boton(
                  t(`${v}.techo.aprobar`),
                  () =>
                    mandar({ cambio: { techo } }, techo === 'nada' ? 'accionRetirada' : undefined),
                  {
                    class: 'boton boton--principal',
                    'data-foco': `techo-${techo}`,
                  },
                ),
          );
        }),
      ),
      nota(t(`${v}.techo.nota`)),
    ),
  ];
}
