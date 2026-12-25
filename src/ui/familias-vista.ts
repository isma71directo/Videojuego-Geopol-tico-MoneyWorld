/**
 * Política › Población › Familias (tarea f35-t3): las medidas de población (ayuda por hijo, permiso de
 * nacimiento, guarderías, planificación familiar y retorno de emigrados), lo que cambiarían en dos años y en
 * 2030 y 2050, y la ley con la que se aprueban.
 */
import { dolares, puntos, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/familias.json';
import configLeyes from '../sim/config/medidas.json';
import {
  enEdadDeTrabajar,
  habitantes,
  mayores,
  menores,
  usuarios,
  type Demografia,
} from '../sim/demografia';
import {
  cambioDeFamilias,
  costeDeFamilias,
  limitesDeFamilias,
  ofrecePlanificacion,
  rentaPorHabitante,
  type CambioFamilias,
  type Familias,
} from '../sim/familias';
import type { AccionGobierno } from '../sim/gobierno';
import {
  familiasDesde,
  preverFamilias,
  preverVotoFamilias,
  proyectarFamilias,
  type PrevisionFamilias,
} from '../sim/ley-familias';
import { familiasEnTramite } from '../sim/medidas';
import type { Partida } from '../sim/partida';
import { el } from './dom';
import { cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import {
  cambioDicho,
  dinero,
  enDecimas,
  enPersonas,
  enPorciento,
  leyDePoblacion,
  masDinero,
  tablaPrevision,
  type FilaPrevista,
} from './ley-poblacion';
import { MEDIDAS_FAMILIAS, valorDeMedida, type MedidaFamilias } from './nombres-familias';
import { conDemografia, corto, proximosAnios, type EstadoConDemografia } from './poblacion-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/indicadores.css';
import './estilos/poblacion.css';

const f = 'juego.familias';

export interface OpcionesFamilias {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}
type Estado = EstadoConDemografia & { familias: Familias };

/** Lo que se está probando, y en qué partida. */
let borrador: { partida: string; cambio: CambioFamilias } = { partida: '', cambio: {} };

function lasCifras(estado: Estado): HTMLElement {
  const { demografia, familias } = estado;
  const coste = costeDeFamilias(estado);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${f}.cifras.hijos`), puntos(demografia.hijos)),
    cifra(t(`${f}.cifras.nacimientos`), corto(demografia.alAnio.nacimientos)),
    cifra(t(`${f}.cifras.menores`), corto(menores(demografia))),
    cifra(t(`${f}.cifras.fuera`), corto(familias.fuera)),
    cifra(t(`${f}.cifras.vuelven`), corto(familias.vuelven)),
    cifra(t(`${f}.cifras.coste`), masDinero(coste)),
  );
}

const DOS_ANIOS: readonly FilaPrevista<PrevisionFamilias>[] = [
  ['nacimientos', (p) => p.nacimientos, corto, enPorciento, 0],
  ['activos', (p) => p.activos, corto, enPorciento, 1],
  ['paro', (p) => 100 * p.mes.paro, porcentaje, enDecimas, -1],
  ['pib', (p) => p.mes.pib, dolares, enPorciento, 1],
  ['gasto', (p) => p.gasto, dinero, masDinero, -1],
  ['saldo', (p) => p.mes.saldo, dinero, masDinero, 1],
  ['vuelven', (p) => p.vuelven, corto, enPersonas, 0],
  ['popularidad', (p) => p.popularidad, conSigno, enDecimas, 1],
];

type Futuro = { d: Demografia; coste: number };
/** Lo que habrá en 2030 y en 2050: cada año, con la ley, y debajo lo que cambia frente a no aprobarla. */
function tablaFutura(estado: Estado, cambio: CambioFamilias | null, fecha: string): HTMLElement {
  const { pensiones } = estado.presupuesto.transversales;
  const hoy = estado.demografia;
  const filas: readonly FilaPrevista<Futuro>[] = [
    ['nacimientos', ({ d }) => d.alAnio.nacimientos, corto, enPorciento, 0],
    ['habitantes', ({ d }) => habitantes(d), corto, enPorciento, 0],
    [
      'alumnos',
      ({ d }) => (100 * usuarios(d, 'educacion')) / usuarios(hoy, 'educacion'),
      indice,
      enPorciento,
      -1,
    ],
    ['trabajadores', ({ d }) => enEdadDeTrabajar(d), corto, enPorciento, 1],
    [
      'porCadaMayor',
      ({ d }) => enEdadDeTrabajar(d) / Math.max(1, mayores(d)),
      puntos,
      enPorciento,
      1,
    ],
    ['pensiones', ({ d }) => (pensiones * mayores(d)) / mayores(hoy), dolares, enPorciento, -1],
    ['coste', ({ coste }) => coste, dinero, masDinero, -1],
  ];
  const anios = proximosAnios(fecha).map(({ anio, faltan }) => ({
    anio,
    sin: proyectarFamilias(estado, null, faltan),
    con: cambio && proyectarFamilias(estado, cambio, faltan),
  }));
  return el(
    'div',
    { class: 'poblacion__proyeccion' },
    el(
      'table',
      { class: 'familias__futuro' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', {}, ''),
          ...anios.map(({ anio }) => el('th', { scope: 'col' }, String(anio))),
        ),
      ),
      el(
        'tbody',
        {},
        ...filas.map((fila) => {
          const [clave, valor, texto] = fila;
          return el(
            'tr',
            { 'data-medida': clave },
            el('th', { scope: 'row' }, t(`${f}.futuro.${clave}`)),
            ...anios.map(({ sin, con }) => {
              const dicho = con && cambioDicho(fila, sin, con);
              return el(
                'td',
                {},
                texto(valor(con ?? sin)),
                dicho ? el('small', { 'data-tono': dicho.tono }, dicho.texto) : null,
              );
            }),
          );
        }),
      ),
    ),
  );
}
/** Los alumnos, con los de ahora como 100. */
const indice = (n: number): string => String(Math.round(n));

const PASOS: Record<Exclude<MedidaFamilias, 'ayuda' | 'retorno'>, number> = {
  permiso: 1,
  guarderias: 0.01,
  planificacion: 0.01,
};
/** Los pasos del dinero: unos cien en todo el recorrido, en números redondos. */
const pasoDelDinero = (maximo: number): number =>
  Math.max(
    1,
    10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, maximo))) - 2) * (maximo < 1000 ? 5 : 1),
  );

function laLey(
  { partida, decidir }: OpcionesFamilias,
  estado: Estado,
  alMover: (seMueve: boolean) => void,
  repintar: () => void,
): HTMLElement {
  const pais = partida.jugador.paisId;
  const { familias, camara, demografia, gabinete } = estado;
  const limites = limitesDeFamilias(estado);
  const renta = rentaPorHabitante(estado);
  const { politica, hoy } = familias;
  const { costes, ritmo } = config;
  const sin = preverFamilias(partida, pais, null)!;
  const ayudas: Record<MedidaFamilias, string> = {
    ayuda: t(`${f}.medidas.ayuda.ayuda`, { menores: corto(menores(demografia)) }),
    permiso: t(`${f}.medidas.permiso.ayuda`, {
      dinero: dolares(costes.semana * renta * demografia.alAnio.nacimientos),
    }),
    guarderias: t(`${f}.medidas.guarderias.ayuda`, {
      hoy: porCiento(hoy.guarderias),
      dinero: dolares(costes.guarderia * renta),
      puntos: puntos(100 * ritmo.guarderias),
    }),
    planificacion: t(`${f}.medidas.planificacion.ayuda`, { hoy: porCiento(hoy.planificacion) }),
    retorno: t(`${f}.medidas.retorno.ayuda`, { fuera: corto(familias.fuera) }),
  };
  const suyas = MEDIDAS_FAMILIAS.filter(
    (x) => x !== 'planificacion' || ofrecePlanificacion(estado),
  );
  return leyDePoblacion<CambioFamilias, MedidaFamilias>({
    via: 'familias',
    partida,
    camara,
    decidir,
    borrador,
    enTramite: familiasEnTramite(gabinete),
    espera: familiasDesde(estado, partida.fecha),
    dias: configLeyes.vias.familias.dias,
    palancas: () =>
      suyas.map((id) => ({
        id,
        nombre: t(`${f}.medidas.${id}.nombre`),
        ayuda: ayudas[id],
        limites: limites[id],
        paso: id === 'ayuda' || id === 'retorno' ? pasoDelDinero(limites[id][1]) : PASOS[id],
        ahora: politica[id],
        formato: (n) => valorDeMedida(id, n),
      })),
    valido: (cambio) => cambioDeFamilias(estado, cambio),
    votos: (cambio) => preverVotoFamilias(estado, cambio),
    efecto: (cambio) => [
      titulo(t('juego.leyPoblacion.dosAnios')),
      tablaPrevision(
        `${f}.prevision`,
        DOS_ANIOS,
        sin,
        cambio && preverFamilias(partida, pais, cambio),
      ),
      nota(t('juego.leyPoblacion.alAnio')),
    ],
    despues: (cambio) => [
      titulo(t(`${f}.futuro.titulo`)),
      tablaFutura(estado, cambio, partida.fecha),
      nota(t(`${f}.futuro.nota`)),
    ],
    presentar: (cambio) => ({ tipo: 'familias', cambio }),
    alMover,
    repintar,
  });
}

export function vistaFamilias(opciones: OpcionesFamilias): VistaRefrescable {
  const { partida } = opciones;
  if (borrador.partida !== partida.id) borrador = { partida: partida.id, cambio: {} };
  let seMueve = false;
  const vista = crearVista('banco poblacion migracion familias', (elemento) => {
    // (Mientras se mueve una palanca no se vuelve a pintar.)
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    if (!conDemografia(estado) || !estado.familias) {
      elemento.replaceChildren(nota(t('juego.poblacion.sinDatos')));
      return;
    }
    const suyo = estado as Estado;
    elemento.replaceChildren(
      lasCifras(suyo),
      laLey(
        opciones,
        suyo,
        (mueve) => (seMueve = mueve),
        () => vista.actualizar(),
      ),
    );
  });
  return vista;
}
