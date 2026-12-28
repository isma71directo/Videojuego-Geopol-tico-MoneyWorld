/**
 * Economía › Trabajo › Ley laboral (Fase 37): los salarios, la fuerza de los sindicatos y la ley con sus nueve
 * medidas; lo que cambiaría en dos años, y cómo se puede pactar antes con los sindicatos y los empresarios.
 */
import { dolares, enteros, porcentaje, puntos } from '../compartido/formato';
import type { NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import config from '../sim/config/laboral.json';
import configLeyes from '../sim/config/medidas.json';
import type { AccionGobierno } from '../sim/gobierno';
import {
  cambioLaboral,
  costeLaboral,
  cumpleLaLey,
  dependientes,
  hogaresConRenta,
  LIMITES_LABORALES,
  MEDIDAS_LABORALES,
  salariosDe,
  type CambioLaboral,
  type MedidaLaboral,
} from '../sim/laboral';
import {
  conLaboral,
  laboralDesde,
  preverLaboral,
  preverVotoLaboral,
  riesgoDeHuelga,
  type EstadoLaboral,
  type PrevisionLaboral,
} from '../sim/ley-laboral';
import { laboralEnTramite } from '../sim/medidas';
import { pactosPara } from '../sim/pactos';
import type { Partida } from '../sim/partida';
import { el } from './dom';
import { cifra, nota, porCiento, titulo } from './gobierno-piezas';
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
import { valorLaboral } from './nombres-laborales';
import { pactadaCon, panelDelPacto } from './pacto-vista';
import { corto } from './poblacion-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/indicadores.css';
import './estilos/laboral.css';
import './estilos/poblacion.css';

const l = 'juego.laboral';

export interface OpcionesLaboral {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** Lo que se está probando, y en qué partida. */
let borrador: { partida: string; cambio: CambioLaboral } = { partida: '', cambio: {} };

/** El dinero que se paga al año a los parados, y de más en renta mínima y en dependencia. */
const enPrestaciones = ({ presupuesto, economia }: EstadoLaboral): number =>
  presupuesto.prestacionParado * economia.paro * presupuesto.activos;
const salario = (n: number): string => dolares(Math.round(n));

function lasCifras(estado: EstadoLaboral): HTMLElement {
  const { economia, presupuesto, laboral } = estado;
  const { medio, bajo, minimo } = salariosDe(estado);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${l}.cifras.medio`), salario(medio)),
    cifra(t(`${l}.cifras.bajo`), salario(bajo)),
    cifra(
      t(`${l}.cifras.minimo`),
      laboral.politica.minimo > 0 ? salario(minimo) : t(`${l}.sinMinimo`),
    ),
    cifra(t(`${l}.cifras.parados`), corto(economia.paro * presupuesto.activos)),
    cifra(t(`${l}.cifras.sindical`), t(`${l}.sobreCien`, { n: enteros(laboral.sindical) })),
    cifra(t(`${l}.cifras.gasto`), dinero(enPrestaciones(estado) + costeLaboral(estado))),
  );
}

const DOS_ANIOS: readonly FilaPrevista<PrevisionLaboral>[] = [
  ['paro', (p) => 100 * p.mes.paro, porcentaje, enDecimas, -1],
  ['medio', (p) => p.medio, salario, enPorciento, 1],
  ['bajo', (p) => p.bajo, salario, enPorciento, 1],
  ['gini', (p) => p.mes.gini, puntos, enDecimas, -1],
  ['pib', (p) => p.mes.pib, dolares, enPorciento, 1],
  ['crisis', (p) => p.crisis, puntos, enDecimas, -1],
  ['gasto', (p) => p.gasto, dinero, masDinero, -1],
  ['saldo', (p) => p.mes.saldo, dinero, masDinero, 1],
  ['sindical', (p) => p.sindical, (n) => enteros(Math.round(n)), enDecimas, 0],
  ['popularidad', (p) => p.popularidad, conSigno, enDecimas, 1],
];

// ── La escala de los salarios (tarea f37-t3) ──

/**
 * El salario mínimo, los bajos y el medio en una línea, y la zona en la que subir el mínimo destruye empleo.
 * Con una ley preparada, cada marca va de donde estaría sin ella a donde llegaría.
 */
function escalaDeSalarios(sin: PrevisionLaboral, con: PrevisionLaboral | null): HTMLElement {
  const e = `${l}.escala`;
  const ahora = con ?? sin;
  const tope = 1.06 * Math.max(sin.medio, ahora.medio);
  const sitio = (n: number): string => `${((100 * n) / tope).toFixed(2)}%`;
  const marcas = (['minimo', 'bajo', 'medio'] as const).filter((k) => ahora[k] > 0);
  return el(
    'figure',
    { class: 'laboral__escala' },
    el(
      'div',
      { class: 'laboral__linea' },
      el('span', {
        class: 'laboral__zona',
        style: `left: ${sitio(config.paro.umbral * ahora.medio)}; right: ${sitio(tope - LIMITES_LABORALES.minimo[1] * ahora.medio)}`,
      }),
      ...marcas.map((k) =>
        el(
          'span',
          {
            class: 'laboral__marca',
            'data-marca': k,
            style: `--de: ${sitio(sin[k])}; left: ${sitio(ahora[k])}`,
          },
          el('b', {}, t(`${e}.${k}`)),
          el('span', {}, salario(ahora[k])),
        ),
      ),
    ),
    el('figcaption', {}, t(`${e}.nota`)),
  );
}

// ── La ley ──

const ICONO: Record<MedidaLaboral, NombreIcono> = {
  minimo: 'salario-minimo',
  jornada: 'jornada',
  despido: 'despido',
  temporales: 'contrato-temporal',
  convenios: 'convenio',
  cuantia: 'prestacion',
  duracion: 'calendario',
  renta: 'renta-minima',
  dependencia: 'silla-ruedas',
};
/** La primera palanca de cada grupo. */
const GRUPO: Partial<Record<MedidaLaboral, string>> = {
  minimo: 'contratos',
  cuantia: 'prestaciones',
};
/** Los pasos de cada palanca. */
const paso = (medida: MedidaLaboral): number =>
  medida === 'jornada' || medida === 'despido' || medida === 'duracion' ? 1 : 0.01;

function laLey(
  opciones: OpcionesLaboral,
  estado: EstadoLaboral,
  alMover: (seMueve: boolean) => void,
  repintar: () => void,
): HTMLElement {
  const { partida, decidir } = opciones;
  const pais = partida.jugador.paisId;
  const { laboral, camara, gabinete, economia, presupuesto, demografia } = estado;
  const { politica, atiende } = laboral;
  const { medio } = salariosDe(estado);
  const enTramite = laboralEnTramite(gabinete);
  const sin = preverLaboral(partida, pais, null)!;
  const ayudas: Record<MedidaLaboral, Record<string, string>> = {
    minimo: { umbral: porCiento(config.paro.umbral) },
    jornada: {},
    despido: {},
    temporales: {},
    convenios: {},
    cuantia: { dinero: dolares(Math.round(presupuesto.prestacionParado)) },
    duracion: { parte: porCiento(laboral.base.derecho) },
    renta: { hogares: corto(hogaresConRenta(estado)) },
    dependencia: {
      hoy: porCiento(atiende),
      personas: demografia ? corto(dependientes(demografia)) : '0',
      dinero: dolares(Math.round(config.dependencia.coste * medio * 12)),
    },
  };
  /** Lo que se cobra al mes, junto a la parte del salario medio. */
  const enDinero: readonly MedidaLaboral[] = ['minimo', 'renta'];
  return leyDePoblacion<CambioLaboral, MedidaLaboral>({
    via: 'laboral',
    partida,
    camara,
    decidir,
    borrador,
    enTramite,
    espera: laboralDesde(estado, partida.fecha),
    dias: configLeyes.vias.laboral.dias,
    palancas: () =>
      MEDIDAS_LABORALES.map((id) => ({
        id,
        ...(GRUPO[id] ? { grupo: t(`${l}.grupos.${GRUPO[id]}`) } : {}),
        nombre: t(`${l}.medidas.${id}.nombre`),
        icono: ICONO[id],
        ayuda: t(`${l}.medidas.${id}.ayuda`, ayudas[id]),
        limites: LIMITES_LABORALES[id],
        paso: paso(id),
        ahora: politica[id],
        formato: (n) =>
          enDinero.includes(id) && n > 0
            ? t(`${l}.conDinero`, { parte: porCiento(n), dinero: dolares(Math.round(n * medio)) })
            : valorLaboral(id, n),
      })),
    otras: () => {
      const llega = cumpleLaLey(economia.nivelRenta, politica.minimo);
      return nota(llega < 0.95 ? t(`${l}.informal`, { parte: porCiento(llega) }) : '');
    },
    valido: (cambio) => cambioLaboral(estado, cambio),
    votos: (cambio) => {
      const { valen } = pactosPara(estado, 'laboral', cambio, partida.fecha);
      return preverVotoLaboral(estado, cambio, { pactos: valen });
    },
    antesDelVoto: (cambio) => [
      panelDelPacto(opciones, 'laboral', cambio, (con) => riesgoDeHuelga(laboral, cambio, con)),
    ],
    efecto: (cambio) => {
      const pactos = cambio
        ? (enTramite?.pactos ?? pactosPara(estado, 'laboral', cambio, partida.fecha).valen)
        : [];
      const con = cambio && preverLaboral(partida, pais, cambio, { pactos });
      return [
        ...pactadaCon(enTramite?.pactos),
        titulo(t('juego.leyPoblacion.dosAnios')),
        escalaDeSalarios(sin, con),
        tablaPrevision(`${l}.prevision`, DOS_ANIOS, sin, con),
        nota(t(`${l}.prevision.nota`)),
      ];
    },
    presentar: (cambio) => ({ tipo: 'laboral', cambio }),
    alMover,
    repintar,
  });
}

export function vistaLaboral(opciones: OpcionesLaboral): VistaRefrescable {
  const { partida } = opciones;
  if (borrador.partida !== partida.id) {
    // (La ley que se preparó para una reunión sigue ahí al volver a cargar la partida.)
    const suyo = partida.paises[partida.jugador.paisId]?.laboral?.borrador;
    borrador = { partida: partida.id, cambio: { ...suyo } };
  }
  let seMueve = false;
  const vista = crearVista('banco poblacion migracion laboral', (elemento) => {
    // (Mientras se mueve una palanca no se vuelve a pintar.)
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    if (!conLaboral(estado)) {
      elemento.replaceChildren(nota(t(`${l}.sinDatos`)));
      return;
    }
    elemento.replaceChildren(
      lasCifras(estado),
      laLey(
        opciones,
        estado,
        (mueve) => (seMueve = mueve),
        () => vista.actualizar(),
      ),
    );
  });
  return vista;
}
