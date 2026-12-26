/**
 * Economía › Recursos › Bosques y pesca (Fase 50): cómo están los bosques, los peces y la tierra de cultivo, de qué
 * regiones salen y lo que se decide sobre ellos, con lo que se prevé.
 */
import type { NombreIcono } from '../av/iconos';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  cambioDeRecursos,
  condicionesDeRecursos,
  fotoDeRecursos,
  hayPara,
  nivelesDeRecursos,
  normaHoy,
  NORMAS_RECURSOS,
  preverRecursos,
  type CambioRecursos,
  type NormaRecursos,
  type PrevisionRecursos,
} from '../sim/decidir-recursos';
import { zonasDe } from '../sim/infraestructuras';
import type { Partida } from '../sim/partida';
import { conRecursos, de2010, maderaYPesca, type ConRecursos } from '../sim/recursos';
import type { Recurso } from '../sim/recursos-2010';
import { cuantoTiene } from '../sim/resumen-recursos';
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
import { cantidadDeRecurso } from './minas-vista';
import { eleccion } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { aplicarODeshacer, elMapa } from './tabla-regional';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/internet.css';
import './estilos/vivienda-agua.css';
import './estilos/recursos.css';

const v = 'juego.recursos.campo';
const ANIOS = [2, 5, 10, 20] as const;
const VER = { bosques: 'arbol', mar: 'pez', cultivos: 'agricultura' } as const satisfies Record<
  string,
  NombreIcono
>;
export type VerCampo = keyof typeof VER;

let mirada: { partida: string; ver: VerCampo; region?: string; prueba: CambioRecursos } = {
  partida: '',
  ver: 'bosques',
  prueba: {},
};
/** Al llegar desde otra pantalla o desde un aviso. */
export function mirarCampo(partida: Partida, ver: VerCampo = 'bosques', region?: string): void {
  mirada = { partida: partida.id, ver, prueba: {}, ...(region ? { region } : {}) };
}

export interface OpcionesCampo extends OpcionesPanorama {
  verRecurso?: (que: Recurso) => void;
}
const EN_EL_MAPA = { bosques: 'madera', mar: 'pesca', cultivos: 'cultivo' } as const;
export function vistaCampo(opciones: OpcionesCampo): VistaRefrescable {
  const { partida, lugares } = opciones;
  if (mirada.partida !== partida.id) mirarCampo(partida);
  const vista = crearVista('banco poblacion infra energia internet casas recursos', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conRecursos(estado)) {
      elemento.replaceChildren(nota(t('juego.recursos.sinDatos')));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const suyo = de2010(estado);
    const partes = {
      bosques: suyo.bosque.partes,
      mar: suyo.pesca.partes,
      cultivos: suyo.cultivo.partes,
    }[mirada.ver];
    const zonas = zonasDe(estado);
    elemento.replaceChildren(
      lasCifras(estado, partida),
      el(
        'section',
        { class: 'banco__panel', 'aria-label': t(`${v}.donde`) },
        titulo(t(`${v}.donde`)),
        botonesDePartes(
          VER,
          mirada.ver,
          { etiqueta: t(`${v}.ver.titulo`), de: (x) => t(`${v}.ver.${x}`) },
          (ver) => {
            sonar('pestana');
            mirada = { ...mirada, ver };
            repintar();
          },
        ),
        ...(zonas.length > 1
          ? elMapa(lugares, repintar, {
              que: mirada.ver,
              valores: Object.fromEntries(zonas.map((z, k) => [z, 100 * (partes[k] ?? 0)])),
              texto: (n) =>
                n < 0.05
                  ? t(`${v}.nada`)
                  : t(`${v}.parte`, { n: n.toFixed(n < 10 ? 1 : 0).replace('.', ',') }),
              elegida: mirada.region,
              alElegir: (region) => {
                if (mirada.region === region) delete mirada.region;
                else mirada.region = region;
                repintar();
              },
              reparte: 4,
            })
          : []),
        nota(t(`${v}.explica.${mirada.ver}`)),
        ...(opciones.verRecurso
          ? [
              el(
                'div',
                { class: 'gob__acciones' },
                boton(
                  t('juego.recursos.enElMapa.ver'),
                  () => opciones.verRecurso?.(EN_EL_MAPA[mirada.ver]),
                  { 'data-foco': 'campo-mapa' },
                ),
              ),
            ]
          : []),
      ),
      lasNormas(opciones, estado, repintar),
    );
  });
  return vista;
}

function lasCifras(estado: ConRecursos, partida: Partida): HTMLElement {
  const { bosque, pesca, tierra } = estado.recursos;
  const suyo = de2010(estado);
  const cuanto = (que: 'madera' | 'pesca' | 'cultivo'): string =>
    cantidadDeRecurso(que, cuantoTiene(estado as never, que, partida.fecha)[0]);
  const { madera, pesca: pescado } = maderaYPesca(estado);
  const precios = estado.economia.nivelPrecios;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    ...(suyo.bosque.km2 > 0
      ? [
          cifra(
            t(`${v}.bosque`),
            t('juego.recursos.unidad.km2', {
              n: Math.round(suyo.bosque.km2 * bosque.hay).toLocaleString('es-ES'),
            }),
            tonoDe(Math.abs(bosque.hay - 1) < 0.005 ? 0 : bosque.hay - 1),
          ),
          cifra(t(`${v}.madera`), cuanto('madera')),
        ]
      : []),
    ...(suyo.pesca.captura > 0
      ? [
          cifra(
            t(`${v}.peces`),
            t(`${v}.pecesDe`, { n: porCiento(pesca.peces) }),
            pesca.peces < 0.3 ? 'mal' : pesca.peces > 0.5 ? 'bien' : undefined,
          ),
          cifra(t(`${v}.pescado`), cuanto('pesca')),
        ]
      : []),
    ...(suyo.cultivo.hectareas > 0
      ? [
          cifra(
            t(`${v}.tierra`),
            cuanto('cultivo'),
            tonoDe(Math.abs(tierra - 1) < 0.005 ? 0 : tierra - 1),
          ),
        ]
      : []),
    cifra(t(`${v}.vale`), dolares((madera[0] + pescado[0]) * precios)),
  );
}

const cambio = (n: number): string => (Math.abs(n) < 0.05 ? '—' : cambioPorCiento(n / 100));
/** Cada línea de la previsión y la norma de la que depende (sin bosques no se enseñan los bosques). */
const FILAS: readonly FilaDeAnios<PrevisionRecursos>[] = [
  ['bosque', (p) => 100 * (p.bosque - 1), cambio, 1, 0.1],
  ['madera', (p) => 100 * (p.madera - 1), cambio, 1, 0.1],
  ['tierra', (p) => 100 * (p.tierra - 1), cambio, 1, 0.1],
  ['peces', (p) => 100 * (p.peces - 1), cambio, 1, 0.1],
  ['captura', (p) => 100 * (p.captura - 1), cambio, 1, 0.1],
  ['cria', (p) => 100 * (p.cria - 1), cambio, 1, 0.1],
  ['ambiente', (p) => p.ambiente, (n) => (n ? conSigno(n) : '—'), 1, 0.1],
  ['gasto', (p) => p.gasto, (n) => (n ? (n > 0 ? '+' : '') + dolares(n) : '—'), -1, 1e6],
];
const DE_QUE: Record<string, NormaRecursos> = {
  bosque: 'bosque',
  madera: 'bosque',
  tierra: 'bosque',
  peces: 'pesca',
  captura: 'pesca',
  cria: 'criaderos',
};

function lasNormas(
  opciones: OpcionesPanorama,
  estado: ConRecursos,
  repintar: () => void,
): HTMLElement {
  const pedido = cambioDeRecursos(estado, mirada.prueba);
  const c = pedido && condicionesDeRecursos(estado, pedido);
  const iguales = preverRecursos(estado, null, ANIOS);
  const suyas = NORMAS_RECURSOS.filter((k) => hayPara(estado, k));
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.normas.titulo`) },
    titulo(t(`${v}.normas.titulo`)),
    el(
      'div',
      { class: 'casas__normas' },
      ...suyas.map((k) => {
        const nivel = mirada.prueba[k] ?? normaHoy(estado, k);
        return el(
          'div',
          { class: 'casas__norma', 'data-norma': k },
          eleccion(
            t(`${v}.normas.${k}.titulo`),
            nivelesDeRecursos(k).map(String),
            String(nivel),
            (x) => t(`${v}.normas.${k}.${x}.nombre`),
            (x) => {
              mirada.prueba = { ...mirada.prueba, [k]: Number(x) };
              repintar();
            },
          ),
          nota(t(`${v}.normas.${k}.${nivel}.texto`)),
        );
      }),
    ),
    ...(c
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            ...(c.alAnio
              ? [
                  cifra(
                    t('juego.internet.cambiaGasto'),
                    (c.alAnio > 0 ? '+' : '') + dolares(c.alAnio),
                    tonoDe(-c.alAnio),
                  ),
                ]
              : []),
            cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
          ),
          aplicarODeshacer(
            'campo',
            () => {
              const { prueba } = mirada;
              mirada.prueba = {};
              sonar('presupuestoAprobado');
              opciones.decidir({ tipo: 'recursos', accion: { cambio: prueba } });
              repintar();
            },
            () => {
              mirada.prueba = {};
              repintar();
            },
          ),
        ]
      : []),
    el('h4', {}, t(`${v}.prevision.${pedido ? 'conCambio' : 'titulo'}`)),
    tablaDeAnios({
      v: `${v}.prevision`,
      anios: ANIOS,
      filas: FILAS.filter(([clave]) => {
        const de = DE_QUE[clave];
        return !de || suyas.includes(de);
      }),
      hoy: fotoDeRecursos(estado),
      previstos: pedido ? preverRecursos(estado, pedido, ANIOS) : iguales,
      iguales: pedido ? iguales : null,
    }),
    nota(t(`${v}.normas.nota`)),
  );
}
