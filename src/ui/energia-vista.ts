/**
 * Política › Infraestructuras › Energía (Fase 45), y lo mismo en el Ministerio de Energía: con qué se produce la
 * electricidad y quién la gasta, y lo que se decide de cada tipo de central: si las empresas pueden construirla,
 * con qué ayudas y cuándo se cierra. El Estado construye las suyas por regiones, como las demás obras.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearMes } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/energia.json';
import {
  cambioDeEnergia,
  condicionesDeEnergia,
  NIVELES_AYUDA,
  PLAZOS_CIERRE,
  preverEnergia,
  type CambioEnergia,
  type PrevisionEnergia,
} from '../sim/decidir-energia';
import {
  co2De,
  conEnergia,
  costeDeLasAyudas,
  costeDeNueva,
  loQueGanaElEstado,
  parteLimpia,
  riosLibres,
  type Energia,
  type EstadoConEnergia,
  type NivelAyuda,
} from '../sim/energia';
import {
  CENTRALES,
  energiaDe2010,
  recursoDe,
  USOS_ENERGIA,
  type TipoCentral,
} from '../sim/energia-2010';
import {
  paisDe,
  porRegiones,
  resumenDe,
  zonasDe,
  type InfraRegional,
} from '../sim/infraestructuras';
import type { EstadoPais, Partida } from '../sim/partida';
import { losCombustibles } from './combustibles-vista';
import { losResiduos } from './residuos-vista';
import { barraDePartes } from './componentes/graficos';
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
import { barraDeEstado } from './infraestructuras-vista';
import { mapaDeRegiones } from './mapa-regiones';
import { barraDelMix, columnasDelMix, type AnioDelMix } from './mix-electrico';
import {
  conPocos,
  ICONO_INFRA,
  nombreInfra,
  porMwh,
  potencia,
  teravatios,
} from './nombres-infraestructuras';
import { nombreMinisterio } from './nombres-gobierno';
import { eleccion, nombreZona } from './obras-piezas';
import { pedirObra, tarjetaDeObra } from './obras-vista';
import type { OpcionesPanorama } from './panorama-infra';
import { laRed } from './red-vista';
import { elPrecio } from './precio-luz-vista';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { elementoDeMinisterio } from './secciones';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/energia.css';

const v = 'juego.energia';
const megatoneladas = (n: number): string => t(`${v}.toneladas`, { n: conPocos(n) });
const ANIOS = [5, 10, 20] as const;
type EstadoE = EstadoPais & EstadoConEnergia;

/** Las partes de la pestaña. */
const PARTES = {
  produccion: 'bombilla',
  centrales: 'central-eolica',
  red: 'linea-electrica',
  precio: 'billete',
  combustibles: 'barril',
} as const satisfies Record<string, NombreIcono>;
type Parte = keyof typeof PARTES;

/** El tipo de central que se mira, la región y lo que se está probando para él. */
interface Mirada {
  partida: string;
  parte: Parte;
  tipo: TipoCentral;
  region?: string;
  prueba: CambioEnergia;
}
const nueva = (partida: string): Mirada => ({
  partida,
  parte: 'produccion',
  tipo: 'solar',
  prueba: {},
});
let mirada = nueva('');

/** Al llegar desde otra pantalla: qué central se enseña, y de qué región. */
export function mirarCentral(partida: Partida, tipo: TipoCentral, region?: string): void {
  mirada = {
    ...nueva(partida.id),
    parte: 'centrales',
    tipo,
    ...(region === undefined ? {} : { region }),
  };
}

/** Al llegar desde un aviso: la parte que se enseña. */
export function mirarParte(partida: Partida, parte: Parte): void {
  mirada = { ...nueva(partida.id), parte };
}

/** Lo previsto sin cambiar nada: se guarda mientras no cambie el mes ni lo decidido. */
let previsto: { clave: string; anios: PrevisionEnergia[] } = { clave: '', anios: [] };
function loPrevisto(estado: EstadoE, partida: Partida): PrevisionEnergia[] {
  const { politica, primas } = estado.energia;
  const obras = estado.infraestructuras.obras.length;
  const clave = `${partida.id}|${partida.fecha.slice(0, 7)}|${JSON.stringify([politica, Object.keys(primas), obras])}`;
  if (previsto.clave !== clave) {
    previsto = { clave, anios: preverEnergia(estado, null, ANIOS, partida.fecha) };
  }
  return previsto.anios;
}

export interface OpcionesEnergia extends OpcionesPanorama {
  /** En el ministerio no hace falta el camino al ministerio. */
  enElMinisterio?: boolean;
}
export function vistaEnergia(opciones: OpcionesEnergia): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = nueva(partida.id);
  const vista = crearVista('banco poblacion infra energia', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conEnergia(estado)) {
      elemento.replaceChildren(nota(t(`${v}.sinDatos`)));
      return;
    }
    const repintar = (): void => vista.actualizar();
    elemento.replaceChildren(
      lasCifras(estado),
      ...siFalta(estado.energia),
      botonesDePartes(
        PARTES,
        mirada.parte,
        { etiqueta: t(`${v}.partes.titulo`), de: (x) => t(`${v}.partes.${x}`) },
        (parte) => {
          sonar('pestana');
          mirada = { ...mirada, parte };
          repintar();
        },
      ),
      ...enCadaParte[mirada.parte](opciones, estado, repintar),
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
                  'data-ir': `${elementoDeMinisterio('energia')}/infraestructuras`,
                },
                t('juego.obras.panorama.alMinisterio', {
                  ministerio: nombreMinisterio('energia'),
                }),
              ),
            ),
          ]),
    );
  });
  return vista;
}

const enCadaParte: Readonly<
  Record<Parte, (o: OpcionesEnergia, estado: EstadoE, repintar: () => void) => HTMLElement[]>
> = {
  produccion: ({ partida }, estado) => [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.mix`) },
      titulo(t(`${v}.produccion`)),
      barraDelMix(estado.energia.genera, estado.energia.compra),
      columnasDelMix(losAnios(estado, partida)),
    ),
    laDemanda(estado),
    nota(t(`${v}.comoFunciona`)),
  ],
  centrales: (opciones, estado, repintar) => [lasCentrales(opciones, estado, repintar)],
  red: laRed,
  precio: elPrecio,
  combustibles: losCombustibles,
};

/** Lo principal: lo que se gasta, lo que cuesta, lo que contamina y lo que se paga. */
function lasCifras(estado: EstadoE): HTMLElement {
  const { energia } = estado;
  const { base, puesto } = energia;
  const de2010 = energiaDe2010(paisDe(estado, zonasDe(estado)))!;
  const limpia = parteLimpia(energia.genera);
  const deMas = energia.coste - base.coste;
  const produccion = Math.round(10000 * (puesto[0] + puesto[1])) / 100;
  const ayudas = costeDeLasAyudas(estado);
  const gana = loQueGanaElEstado(estado);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.demanda`), t(`${v}.alAnio`, { n: teravatios(energia.demanda) })),
    cifra(
      t(`${v}.margen`),
      porCiento(energia.margen),
      energia.margen < 1 ? 'mal' : energia.margen >= config.empresas.sobra[0]! ? 'bien' : undefined,
    ),
    cifra(
      t(`${v}.cuesta`),
      porMwh(energia.coste),
      Math.abs(deMas) < 1 ? undefined : tonoDe(-deMas),
    ),
    cifra(
      t(`${v}.sinEmisiones`),
      porCiento(limpia),
      tonoDe(Math.round(100 * (limpia - parteLimpia(de2010.genera)))),
    ),
    cifra(t(`${v}.co2`), megatoneladas(co2De(energia.genera))),
    ...(Math.abs(energia.compra) > 0.05
      ? [
          cifra(
            t(`${v}.${energia.compra > 0 ? 'seCompra' : 'seVende'}`),
            t(`${v}.alAnio`, { n: teravatios(Math.abs(energia.compra)) }),
          ),
        ]
      : []),
    cifra(t(`${v}.enLaProduccion`), `${conSigno(produccion)} %`, tonoDe(produccion)),
    ...(ayudas > 0
      ? [cifra(t(`${v}.pagaAyudas`), t('juego.obras.alAnio', { n: dolares(ayudas) }), 'mal')]
      : []),
    ...(gana
      ? [cifra(t(`${v}.ganaElEstado`), t('juego.obras.alAnio', { n: dolares(gana) }), tonoDe(gana))]
      : []),
  );
}
function siFalta({ falta, demanda }: Energia): HTMLElement[] {
  const parte = falta / Math.max(1e-6, demanda);
  if (parte < 0.001) return [];
  return [
    el(
      'p',
      { class: 'energia__falta', role: 'status' },
      icono('bombilla'),
      t(`${v}.avisoFalta`, { n: teravatios(falta), parte: porCiento(Math.max(0.01, parte)) }),
    ),
  ];
}

/** Las columnas: 2010, los años que han pasado (como mucho seis), hoy y los que vienen. */
function losAnios(estado: EstadoE, partida: Partida): AnioDelMix[] {
  const { energia } = estado;
  const hoy = Number(partida.fecha.slice(0, 4));
  const de2010 = energiaDe2010(paisDe(estado, zonasDe(estado)))!;
  // (Cada enero se apunta lo del año anterior.)
  const pasados = (energia.serie ?? []).map((fila, k, serie) => ({
    anio: hoy - serie.length + k,
    genera: Object.fromEntries(CENTRALES.map((tipo, i) => [tipo, fila[i] ?? 0])) as Record<
      TipoCentral,
      number
    >,
  }));
  const cada = Math.max(1, Math.ceil(pasados.length / 6));
  const elegidos = pasados.filter((p, k) => p.anio > 2010 && (pasados.length - k) % cada === 0);
  return [
    ...(hoy > 2010 ? [{ nombre: '2010', genera: de2010.genera }] : []),
    ...elegidos.map((p) => ({ nombre: String(p.anio), genera: p.genera })),
    { nombre: t(`${v}.hoy`), genera: energia.genera },
    ...loPrevisto(estado, partida).map((p, k) => ({
      nombre: String(hoy + ANIOS[k]!),
      genera: p.genera,
      previsto: true,
    })),
  ];
}

const ICONO_USO: Readonly<Record<(typeof USOS_ENERGIA)[number], NombreIcono>> = {
  industria: 'industria',
  servicios: 'edificio',
  hogares: 'bombilla',
  transporte: 'tren',
  campo: 'agricultura',
};
function laDemanda({ energia, infraestructuras, territorio }: EstadoE): HTMLElement {
  const estado = { infraestructuras, territorio };
  const { usos } = energiaDe2010(paisDe(estado, zonasDe(estado)))!;
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.usos.titulo`) },
    titulo(t(`${v}.usos.titulo`)),
    barraDePartes({
      titulo: t(`${v}.usos.quien`),
      partes: USOS_ENERGIA.map((uso, color) => ({
        etiqueta: t(`${v}.usos.${uso}`),
        valor: energia.usos[uso],
        color,
        icono: ICONO_USO[uso],
      })),
      formato: teravatios,
    }),
    // (Al empezar no ha cambiado nada: no se enseña.)
    USOS_ENERGIA.some((uso) => Math.abs(energia.usos[uso] - usos[uso]) > 0.005 * usos[uso])
      ? el(
          'ul',
          { class: 'gob__cifras' },
          ...USOS_ENERGIA.filter((uso) => usos[uso] > 0.01).map((uso) =>
            cifra(
              t(`${v}.usos.desde2010`, { uso: t(`${v}.usos.${uso}`) }),
              cambioPorCiento(energia.usos[uso] / usos[uso] - 1),
            ),
          ),
        )
      : null,
    nota(t(`${v}.usos.nota`)),
  );
}

// ── Cada tipo de central ──

function lasCentrales(
  opciones: OpcionesEnergia,
  estado: EstadoE,
  repintar: () => void,
): HTMLElement {
  const { tipo } = mirada;
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.centrales`) },
    titulo(t(`${v}.centrales`)),
    botonesDePartes(
      Object.fromEntries(CENTRALES.map((x) => [x, ICONO_INFRA[x]])) as Record<
        TipoCentral,
        NombreIcono
      >,
      tipo,
      { etiqueta: t(`${v}.cuales`), de: nombreInfra },
      (x) => {
        sonar('pestana');
        mirada = { partida: mirada.partida, parte: mirada.parte, tipo: x, prueba: {} };
        repintar();
      },
    ),
    el(
      'div',
      { class: 'energia__central', 'data-central': tipo },
      ...deUnTipo(estado, tipo),
      ...(tipo === 'nuclear' ? losResiduos(opciones, estado, repintar) : []),
      laPolitica(opciones, estado, tipo, repintar),
      ...porLasRegiones(opciones, estado, tipo, repintar),
    ),
  );
}

function deUnTipo(estado: EstadoE, tipo: TipoCentral): HTMLElement[] {
  const { energia } = estado;
  const { politica, estatales, hacen, genera } = energia;
  const r = resumenDe(estado, tipo);
  const total = CENTRALES.reduce((n, x) => n + genera[x], 0);
  const suya = politica[tipo] ?? {};
  const etiquetas: [string, 'bien' | 'mal' | undefined][] = [
    ...(suya.sinPermiso ? [[t(`${v}.como.prohibida`), 'mal'] as [string, 'mal']] : []),
    ...(suya.cierre
      ? [[t(`${v}.como.cierra`, { fecha: formatearMes(suya.cierre) }), 'mal'] as [string, 'mal']]
      : []),
    ...(suya.ayuda
      ? [
          [
            t(`${v}.como.ayuda`, { nivel: t(`${v}.ayudas.${suya.ayuda}`).toLowerCase() }),
            'bien',
          ] as [string, 'bien'],
        ]
      : []),
  ];
  return [
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.potencia`), potencia(r.cap)),
      cifra(
        t(`${v}.produceHoy`),
        t(`${v}.parteDelMix`, {
          n: teravatios(genera[tipo]),
          parte: porCiento(total > 0 ? genera[tipo] / total : 0),
        }),
      ),
      ...(r.cap > 0 ? [cifra(t(`${v}.trabaja`), porCiento(r.llenas))] : []),
      cifra(
        t(`${v}.nueva`),
        porMwh(costeDeNueva(estado, tipo)),
        tonoDe(energia.coste - costeDeNueva(estado, tipo)),
      ),
      ...((hacen[tipo] ?? 0) >= 1
        ? [cifra(t(`${v}.construyen`), `+${potencia(hacen[tipo]!)}`, 'bien')]
        : []),
      ...(estatales[tipo] ? [cifra(t(`${v}.delEstado`), potencia(estatales[tipo]!))] : []),
    ),
    ...(etiquetas.length > 0
      ? [
          el(
            'ul',
            { class: 'energia__estado' },
            ...etiquetas.map(([texto, tono]) => el('li', { 'data-tono': tono }, texto)),
          ),
        ]
      : []),
    nota(t(`${v}.asi.${tipo}`)),
  ];
}

interface Dentro {
  mw: number;
  parte: number;
  coste: number;
  margen: number;
  falta: number;
  co2: number;
  ayudas: number;
}
const FILAS: FilaDeAnios<Dentro>[] = [
  ['mw', (p) => p.mw, potencia, 1, Infinity],
  ['parte', (p) => 100 * p.parte, (n) => `${Math.round(n)} %`, 1, Infinity],
  ['coste', (p) => p.coste, porMwh, -1, 0.5],
  ['margen', (p) => 100 * p.margen, (n) => `${Math.round(n)} %`, 1, 1],
  ['falta', (p) => p.falta, teravatios, -1, 0.05],
  ['co2', (p) => p.co2, megatoneladas, -1, 0.1],
  ['ayudas', (p) => p.ayudas, dolares, -1, 1e5],
];
const dentroDe = (p: PrevisionEnergia, tipo: TipoCentral): Dentro => ({
  mw: p.mw[tipo],
  parte:
    p.genera[tipo] /
    Math.max(
      1e-6,
      CENTRALES.reduce((n, x) => n + p.genera[x], 0),
    ),
  coste: p.coste,
  margen: p.margen,
  falta: p.falta,
  co2: co2De(p.genera),
  ayudas: p.ayudas,
});

const sin = (prueba: CambioEnergia, que: keyof CambioEnergia): CambioEnergia => {
  const resto = { ...prueba };
  delete resto[que];
  return resto;
};
/** Lo que se decide para las empresas, con lo que se prevé y lo que cuesta. */
function laPolitica(
  { partida, decidir }: OpcionesEnergia,
  estado: EstadoE,
  tipo: TipoCentral,
  repintar: () => void,
): HTMLElement {
  const { energia } = estado;
  const suya = energia.politica[tipo] ?? {};
  const { prueba } = mirada;
  const probar = (cambio: CambioEnergia): void => {
    mirada.prueba = { ...prueba, ...cambio };
    repintar();
  };
  const cambio = cambioDeEnergia(estado, { que: tipo, cambio: prueba });
  const iguales = loPrevisto(estado, partida);
  const previstos = cambio
    ? preverEnergia(estado, { que: tipo, cambio }, ANIOS, partida.fecha)
    : iguales;
  const hoy: Dentro = dentroDe(
    {
      ...energia,
      mw: { [tipo]: resumenDe(estado, tipo).cap } as Record<TipoCentral, number>,
      ayudas: costeDeLasAyudas(estado),
      hogares: 0,
      industria: 0,
      paga: 0,
    },
    tipo,
  );
  const permiso = prueba.permiso ?? !suya.sinPermiso;
  const cierre = prueba.cierre === undefined ? (suya.cierre ? 'sigue' : 'no') : prueba.cierre;
  const c = cambio && condicionesDeEnergia(estado, { que: tipo, cambio });
  const paga = energia.primas[tipo] ?? 0;
  return el(
    'section',
    { class: 'obras__pedido', 'aria-label': t(`${v}.politica`) },
    el('h4', {}, t(`${v}.politica`)),
    eleccion(
      t(`${v}.permisos.titulo`),
      ['permitir', 'prohibir'] as const,
      permiso ? 'permitir' : 'prohibir',
      (x) => t(`${v}.permisos.${x}`),
      (x) => probar({ permiso: x === 'permitir' }),
    ),
    eleccion(
      t(`${v}.ayudas.titulo`),
      NIVELES_AYUDA.map(String),
      String(prueba.ayuda ?? suya.ayuda ?? 0),
      (x) => t(`${v}.ayudas.${x}`),
      (x) => probar({ ayuda: Number(x) as NivelAyuda }),
    ),
    ...(resumenDe(estado, tipo).cap > 0
      ? [
          eleccion(
            t(`${v}.cierre.titulo`),
            [...(suya.cierre ? ['sigue'] : []), 'no', ...PLAZOS_CIERRE.map(String)],
            String(cierre ?? 'no'),
            (x) =>
              x === 'sigue'
                ? formatearMes(suya.cierre!)
                : x === 'no'
                  ? t(`${v}.cierre.no`)
                  : t(`${v}.cierre.en`, { n: x }),
            (x) => {
              if (x === 'sigue') {
                mirada.prueba = sin(prueba, 'cierre');
                repintar();
              } else probar({ cierre: x === 'no' ? null : Number(x) });
            },
          ),
        ]
      : []),
    ...(paga > 0
      ? [
          eleccion(
            t(`${v}.primas.titulo`),
            ['pagar', 'dejar'] as const,
            prueba.sinPrimas ? 'dejar' : 'pagar',
            (x) => t(`${v}.primas.${x}`),
            (x) => {
              mirada.prueba =
                x === 'dejar' ? { ...prueba, sinPrimas: true } : sin(prueba, 'sinPrimas');
              repintar();
            },
          ),
        ]
      : []),
    tablaDeAnios({
      v: `${v}.prevision`,
      anios: ANIOS,
      filas: FILAS,
      hoy,
      previstos: previstos.map((p) => dentroDe(p, tipo)),
      iguales: cambio ? iguales.map((p) => dentroDe(p, tipo)) : null,
    }),
    ...(c
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            ...(c.indemniza ? [cifra(t(`${v}.indemniza`), dolares(c.indemniza), 'mal')] : []),
            ...(c.ahorra
              ? [cifra(t(`${v}.ahorra`), t('juego.obras.alAnio', { n: dolares(c.ahorra) }), 'bien')]
              : []),
            ...(c.confianza
              ? [cifra(t(`${v}.confianza`), conSigno(c.confianza), tonoDe(c.confianza))]
              : []),
            cifra(t('juego.obras.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
          ),
          el(
            'div',
            { class: 'gob__acciones' },
            boton(
              t(`${v}.aplicar`),
              () => {
                mirada.prueba = {};
                sonar(
                  cambio.cierre || cambio.permiso === false
                    ? 'accionRetirada'
                    : 'presupuestoAprobado',
                );
                decidir({ tipo: 'energia', accion: { que: tipo, cambio } });
                repintar();
              },
              { class: 'boton boton--principal', 'data-foco': 'energia-aplicar' },
            ),
            boton(
              t('juego.leyPoblacion.deshacer'),
              () => {
                mirada.prueba = {};
                sonar('pestana');
                repintar();
              },
              { 'data-foco': 'energia-deshacer' },
            ),
          ),
        ]
      : [nota(t(`${v}.notaPolitica`, { n: String(config.ayudas.anios) }))]),
  );
}

// ── Las regiones: las centrales del Estado ──

/** Lo que da cada región de lo que usa la central: viento, sol o ríos; null si da igual dónde. */
function recursos(estado: EstadoE, tipo: TipoCentral): ((k: number) => string) | null {
  if (tipo === 'hidraulica') {
    const libres = riosLibres(estado);
    return (k) => potencia(libres[k] ?? 0);
  }
  const de = recursoDe(paisDe(estado, zonasDe(estado)), tipo);
  return de && ((k) => cambioPorCiento((de[k] ?? 1) - 1));
}
function porLasRegiones(
  opciones: OpcionesEnergia,
  estado: EstadoE,
  tipo: TipoCentral,
  repintar: () => void,
): HTMLElement[] {
  const { partida, lugares: suministro } = opciones;
  const zonas = zonasDe(estado);
  const filas = porRegiones(estado, tipo);
  const recurso = recursos(estado, tipo);
  const mas = Math.max(1, ...filas.map((r) => r.cap));
  const elegir = (region: string): void => {
    if (mirada.region === region) delete mirada.region;
    else mirada.region = region;
    repintar();
  };
  const { lugares } = suministro;
  if (!lugares) void suministro.pedir().then(repintar, () => undefined);
  const mapa =
    lugares &&
    zonas.length > 1 &&
    mapaDeRegiones({
      lugares,
      que: 'central',
      valores: Object.fromEntries(filas.map((r) => [r.region, (100 * r.cap) / mas])),
      texto: (n) => potencia((n * mas) / 100),
      elegida: mirada.region,
      alElegir: elegir,
    });
  const detalle = (r: InfraRegional): HTMLElement[] =>
    r.obra
      ? [tarjetaDeObra(opciones, estado, r.obra, repintar, { conRegion: false })]
      : pedirObra(opciones, estado, tipo, r, repintar);
  const [unica] = filas;
  if (filas.length === 1 && unica) {
    return [el('h4', {}, t(`${v}.regiones.titulo`)), ...detalle(unica)];
  }
  return [
    el('h4', {}, t(`${v}.regiones.titulo`)),
    ...(mapa ? [mapa.elemento] : []),
    el(
      'div',
      { class: 'regiones__tabla' },
      el(
        'table',
        { class: 'banco__tabla infra__tabla' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { scope: 'col' }, t(`${v}.regiones.region`)),
            el('th', { scope: 'col' }, t(`${v}.potencia`)),
            ...(recurso ? [el('th', { scope: 'col' }, t(`${v}.recurso.${tipo}`))] : []),
            el('th', { scope: 'col' }, t('juego.infraestructuras.regiones.estado')),
            el('th', { scope: 'col' }, t('juego.infraestructuras.regiones.obras')),
          ),
        ),
        el(
          'tbody',
          {},
          ...filas
            .map((r, k) => ({ r, k }))
            .sort(
              (a, b) =>
                b.r.cap - a.r.cap ||
                nombreZona(a.r.region, partida).localeCompare(
                  nombreZona(b.r.region, partida),
                  'es',
                ),
            )
            .flatMap(({ r, k }) => {
              const elegida = mirada.region === r.region;
              const abrir = (): void => {
                sonar('boton');
                elegir(r.region);
              };
              return [
                el(
                  'tr',
                  { 'data-region': r.region, ...(elegida ? { 'data-elegida': '' } : {}) },
                  el(
                    'th',
                    { scope: 'row' },
                    boton(nombreZona(r.region, partida), abrir, {
                      class: 'regiones__nombre',
                      'aria-expanded': String(elegida),
                      'data-foco': `central-${r.region}`,
                    }),
                  ),
                  el('td', {}, r.cap > 0 ? potencia(r.cap) : '—'),
                  ...(recurso ? [el('td', {}, recurso(k))] : []),
                  el('td', {}, r.cap > 0 ? barraDeEstado(r.estado) : '—'),
                  el(
                    'td',
                    {},
                    r.obra
                      ? el(
                          'span',
                          { class: 'infra__obra' },
                          icono('grua'),
                          t('juego.transporte.enObras'),
                        )
                      : boton(
                          t(`juego.infraestructuras.regiones.${elegida ? 'cerrar' : 'elegir'}`),
                          abrir,
                          { class: 'boton infra__reparar', 'data-foco': `obras-${r.region}` },
                        ),
                  ),
                ),
                ...(elegida
                  ? [
                      el(
                        'tr',
                        { class: 'infra__detalle' },
                        el('td', { colspan: recurso ? '5' : '4' }, ...detalle(r)),
                      ),
                    ]
                  : []),
              ];
            }),
        ),
      ),
    ),
  ];
}
