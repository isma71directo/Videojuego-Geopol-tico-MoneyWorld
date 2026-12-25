/**
 * Economía › Trabajo › Pensiones (Fase 38): los pensionistas, lo que cobran, el fondo de reserva y la reforma con
 * sus cinco medidas; lo que pasaría en los próximos veinte años, y el pacto con los sindicatos y los empresarios.
 */
import { dolares, puntos } from '../compartido/formato';
import { t } from '../i18n';
import configLeyes from '../sim/config/medidas.json';
import config from '../sim/config/pensiones.json';
import type { Demografia } from '../sim/demografia';
import type { AccionGobierno } from '../sim/gobierno';
import {
  conPensiones,
  costeDeReforma,
  gustoPensionesConPacto,
  pensionesDesde,
  preverVotoPensiones,
  riesgoPorPensiones,
  type EstadoPensiones,
} from '../sim/ley-pensiones';
import { pensionesEnTramite } from '../sim/medidas';
import { pactosPara } from '../sim/pactos';
import type { Partida } from '../sim/partida';
import {
  animoObjetivo,
  cambioDePensiones,
  LIMITES_PENSIONES,
  MEDIDAS_PENSIONES,
  pasoDePensiones,
  pensionistas,
  pensionMedia,
  poblacionFutura,
  proyectarPensiones,
  type AnioDePensiones,
  type CambioPensiones,
  type MedidaPensiones,
} from '../sim/pensiones';
import { totalIngresos } from '../sim/presupuesto';
import { graficoLineas } from './componentes/graficos';
import { el } from './dom';
import { boton, cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import {
  dinero,
  enDecimas,
  enPorciento,
  leyDePoblacion,
  masDinero,
  tablaPrevision,
  type FilaPrevista,
} from './ley-poblacion';
import { edadEnAnios, valorPensiones } from './nombres-pensiones';
import { pactadaCon, panelDelPacto } from './pacto-vista';
import { corto } from './poblacion-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/indicadores.css';
import './estilos/laboral.css';
import './estilos/poblacion.css';

const p = 'juego.pensiones';
/** Los años que se proyectan. */
export const ANIOS_PENSIONES = 20;

export interface OpcionesPensiones {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** Lo que se está probando, y en qué partida. */
let borrador: { partida: string; cambio: CambioPensiones } = { partida: '', cambio: {} };
/** La población de los próximos años: solo se calcula una vez al mes. */
let futura: { clave: string; anios: Demografia[] } = { clave: '', anios: [] };
function losProximosAnios(partida: Partida, d: Demografia): Demografia[] {
  const clave = `${partida.id} ${partida.jugador.paisId} ${partida.fecha.slice(0, 7)}`;
  if (futura.clave !== clave) futura = { clave, anios: poblacionFutura(d, ANIOS_PENSIONES) };
  return futura.anios;
}

function lasCifras(estado: EstadoPensiones): HTMLElement {
  const { pensiones, demografia, presupuesto } = estado;
  const cobran = pensionistas(demografia, pensiones.hoy);
  const cotizaciones = presupuesto.ingresos.cotizaciones * config.gasto.parte;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${p}.cifras.pensionistas`), corto(cobran)),
    cifra(t(`${p}.cifras.media`), dolares(Math.round(pensionMedia(estado)))),
    cifra(t(`${p}.cifras.porPensionista`), puntos(presupuesto.activos / Math.max(1, cobran))),
    cifra(
      t(`${p}.cifras.animo`),
      t('juego.laboral.sobreCien', { n: String(Math.round(pensiones.animo)) }),
      pensiones.animo < 40 ? 'mal' : pensiones.animo > 60 ? 'bien' : undefined,
    ),
    cifra(t(`${p}.cifras.fondo`), dinero(pensiones.fondo)),
    cifra(t(`${p}.cifras.saldo`), dinero(cotizaciones - presupuesto.transversales.pensiones)),
  );
}

/** El sistema, dentro de veinte años. */
interface Final extends AnioDePensiones {
  animo: number;
  popularidad: number;
  /** Lo que cuesta de más al Estado al año, de media, en diez años. */
  coste: number;
}
const FINAL: readonly FilaPrevista<Final>[] = [
  ['pensionistas', (x) => x.pensionistas, corto, enPorciento, 0],
  ['porPensionista', (x) => x.porPensionista, puntos, enPorciento, 1],
  ['gasto', (x) => x.gasto, dinero, masDinero, -1],
  ['cotizaciones', (x) => x.cotizaciones, dinero, masDinero, 1],
  ['saldo', (x) => x.saldo, dinero, masDinero, 1],
  ['fondo', (x) => x.fondo, dinero, masDinero, 1],
];
const AHORA: readonly FilaPrevista<Final>[] = [
  ['coste', (x) => x.coste, dinero, masDinero, -1],
  ['animo', (x) => x.animo, (n) => String(Math.round(n)), enDecimas, 1],
  ['popularidad', (x) => x.popularidad, conSigno, enDecimas, 1],
];

/** Lo que se paga y lo que entra, año a año, con la reforma y sin ella. */
function laProyeccion(
  anioDeHoy: number,
  sin: readonly AnioDePensiones[],
  con: readonly AnioDePensiones[] | null,
): HTMLElement {
  const linea = (anios: readonly AnioDePensiones[], que: 'gasto' | 'cotizaciones') =>
    anios.map((x) => [anioDeHoy + x.anio, x[que]] as const);
  const g = `${p}.grafico`;
  return graficoLineas({
    titulo: t(`${g}.titulo`),
    series: con
      ? [
          { nombre: t(`${g}.gastoSin`), puntos: linea(sin, 'gasto') },
          { nombre: t(`${g}.gastoCon`), puntos: linea(con, 'gasto') },
          { nombre: t(`${g}.cotizaciones`), puntos: linea(con, 'cotizaciones') },
        ]
      : [
          { nombre: t(`${g}.gasto`), puntos: linea(sin, 'gasto') },
          { nombre: t(`${g}.cotizaciones`), puntos: linea(sin, 'cotizaciones') },
        ],
    alto: 220,
    etiquetas: false,
    animado: true,
    formatoY: dolares,
    marcasX: [0, 5, 10, 15, 20].map((n) => anioDeHoy + n),
  });
}

function laReforma(
  opciones: OpcionesPensiones,
  estado: EstadoPensiones,
  alMover: (seMueve: boolean) => void,
  repintar: () => void,
): HTMLElement {
  const { partida, decidir } = opciones;
  const { pensiones, camara, gabinete, demografia, presupuesto } = estado;
  const { politica, hoy } = pensiones;
  const enTramite = pensionesEnTramite(gabinete);
  const anios = losProximosAnios(partida, demografia);
  const sin = proyectarPensiones(estado, anios);
  const alFinal = (
    lista: readonly AnioDePensiones[],
    cambio: CambioPensiones | null,
    popularidad: number,
  ): Final => ({
    ...lista.at(-1)!,
    popularidad,
    coste: cambio ? costeDeReforma(estado, cambio) : 0,
    animo: animoObjetivo({
      ...estado,
      pensiones: { ...pensiones, politica: { ...politica, ...cambio } },
    }),
  });
  const antes = alFinal(sin, null, 0);
  const cotizaciones = presupuesto.ingresos.cotizaciones * config.gasto.parte;
  const ayudas: Record<MedidaPensiones, Record<string, string>> = {
    edad: { hoy: edadEnAnios(hoy.edad), meses: String(Math.round(12 * config.ritmo.edad)) },
    cuantia: { hoy: porCiento(hoy.cuantia) },
    cobertura: { hoy: porCiento(hoy.cobertura) },
    cuentas: { dinero: dolares(0.1 * cotizaciones) },
    ahorro: {
      fondo: dinero(pensiones.fondo),
      dinero: dolares(0.01 * totalIngresos(presupuesto)),
    },
  };
  return leyDePoblacion<CambioPensiones, MedidaPensiones>({
    via: 'pensiones',
    partida,
    camara,
    decidir,
    borrador,
    enTramite,
    espera: pensionesDesde(estado, partida.fecha),
    dias: configLeyes.vias.pensiones.dias,
    nota: t(`${p}.nota`),
    palancas: () =>
      MEDIDAS_PENSIONES.map((id) => ({
        id,
        nombre: t(`${p}.medidas.${id}.nombre`),
        ayuda: t(`${p}.medidas.${id}.ayuda`, ayudas[id]),
        limites: LIMITES_PENSIONES[id],
        paso: pasoDePensiones(id),
        ahora: politica[id],
        formato: (n) => valorPensiones(id, n),
      })),
    valido: (cambio) => cambioDePensiones(estado, cambio),
    votos: (cambio) =>
      preverVotoPensiones(estado, cambio, {
        pactos: pactosPara(estado, 'pensiones', cambio, partida.fecha).valen,
      }),
    antesDelVoto: (cambio) => [
      panelDelPacto(opciones, 'pensiones', cambio, (con) =>
        riesgoPorPensiones(estado, cambio, con),
      ),
    ],
    efecto: (cambio) => {
      const pactos = cambio
        ? (enTramite?.pactos ?? pactosPara(estado, 'pensiones', cambio, partida.fecha).valen)
        : [];
      const lista = cambio && proyectarPensiones(estado, anios, cambio);
      const despues =
        lista && alFinal(lista, cambio, gustoPensionesConPacto(pensiones, cambio, pactos));
      const anio = Number(partida.fecha.slice(0, 4));
      return [
        ...pactadaCon(enTramite?.pactos),
        titulo(t(`${p}.prevision.titulo`, { anio: String(anio + ANIOS_PENSIONES) })),
        laProyeccion(anio, sin, lista),
        tablaPrevision(`${p}.prevision`, FINAL, antes, despues),
        titulo(t(`${p}.prevision.ahora`)),
        tablaPrevision(`${p}.prevision`, AHORA, antes, despues),
        nota(t(`${p}.prevision.nota`)),
      ];
    },
    presentar: (cambio) => ({ tipo: 'pensiones', cambio }),
    alMover,
    repintar,
  });
}

export function vistaPensiones(opciones: OpcionesPensiones): VistaRefrescable {
  const { partida } = opciones;
  if (borrador.partida !== partida.id) {
    // (La reforma que se preparó para una reunión sigue ahí al volver a cargar la partida.)
    const suyo = partida.paises[partida.jugador.paisId]?.pensiones?.borrador;
    borrador = { partida: partida.id, cambio: { ...suyo } };
  }
  let seMueve = false;
  const vista = crearVista('banco poblacion migracion pensiones', (elemento) => {
    // (Mientras se mueve una palanca no se vuelve a pintar.)
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    if (!conPensiones(estado)) {
      elemento.replaceChildren(nota(t(`${p}.sinDatos`)));
      return;
    }
    elemento.replaceChildren(
      lasCifras(estado),
      el(
        'div',
        { class: 'gob__acciones' },
        nota(t(`${p}.revaloriza`)),
        boton(t(`${p}.presupuesto`), () => undefined, {
          'data-ir': 'ministerio-trabajo/presupuesto',
        }),
      ),
      laReforma(
        opciones,
        estado,
        (mueve) => (seMueve = mueve),
        () => vista.actualizar(),
      ),
    );
  });
  return vista;
}
