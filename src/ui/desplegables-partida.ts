/** Lo que se escoge en la lista del despacho en cada sección de una partida (`desplegables.ts`). */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { prioritariosDe } from '../sim/decidir-imagen';
import { esMiembro, FICHAS_ORG, ORGS, type Org } from '../sim/organizaciones';
import { elOtro, pactosDe } from '../sim/pactos-paises';
import type { Partida } from '../sim/partida';
import { relacionEntre, relacionesDe } from '../sim/relaciones';
import { tensionEntre } from '../sim/tension';
import {
  conGeneral,
  ponerDesplegable,
  type Desplegable,
  type GrupoLineas,
  type Linea,
} from './desplegables';
import { bandera, elMirado, entero, mirarRelacion } from './diplomacia-vista';
import { porCiento, tonoDe } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { ICONO_CLASE_ORG, laMirada, mirarOrg, siglasDe } from './nombres-organizaciones';
import { mirarDentro, seMiraDentro } from './operaciones-vista';
import { faltaElVoto } from './votaciones-vista';

/** Mundo › Organizaciones: primero las del país. */
function lasOrganizaciones(partida: Partida): void {
  const o = 'juego.organizaciones.desplegable';
  const { paisId } = partida.jugador;
  const linea = (org: Org): Linea => ({
    ...{ id: org, nombre: siglasDe(org), titulo: t(`juego.organizaciones.orgs.${org}.nombre`) },
    dibujo: () => icono(ICONO_CLASE_ORG[FICHAS_ORG[org].clase]),
    avisa: partida.propuestasOrg?.some((p) => p.org === org && faltaElVoto(partida, paisId, p))
      ? t(`${o}.vota`)
      : undefined,
  });
  const grupo = (id: 'suyas' | 'demas') => ({
    ...{ id, titulo: t(`${o}.${id}`), cerrado: id === 'demas' },
    lineas: ORGS.filter((org) => esMiembro(partida, org, paisId) === (id === 'suyas')).map(linea),
  });
  ponerDesplegable('organizaciones', {
    grupos: () => [grupo('suyas'), grupo('demas')],
    elegida: () => laMirada(partida),
    elegir: (id) => mirarOrg(partida, id as Org),
  });
}

// ── Países ──

const d = 'juego.diplomacia.desplegable';
/** Cuántos de los más cercanos y de los más alejados salen en la lista. */
const CUANTOS = 5;
interface DePaises {
  delGeneral: readonly string[];
  deLaLinea: readonly string[] | ((id: string) => readonly string[]);
  /** Los grupos, solo con los códigos de los países. */
  grupos: () => { id: string; paises: readonly string[] }[];
  /** La cifra de cada uno; si no se dice, la relación. */
  detalle?: (pais: string) => Pick<Linea, 'detalle' | 'tono'>;
  avisa?: (pais: string) => string | undefined;
  /** El propio país, si también tiene su línea. */
  propio?: {
    avisa: () => string | undefined;
    elegida: () => boolean;
    elegir: (si: boolean) => void;
  };
}
/** Un desplegable de países: «General», el que se mira, los de cada grupo y una lista con todos. */
function dePaises(partida: Partida, elemento: string, opciones: DePaises): Desplegable {
  const { paisId } = partida.jugador;
  const { propio } = opciones;
  const relacion = (pais: string): Pick<Linea, 'detalle' | 'tono'> => {
    const puntos = Math.round(relacionEntre(partida, paisId, pais));
    return { detalle: entero(puntos), tono: tonoDe(puntos) };
  };
  const mirado = (): string => elMirado({ partida, pais: paisId }, relacionesDe(partida, paisId));
  const linea = (pais: string): Linea => ({
    ...{ id: pais, nombre: nombrePais(pais), dibujo: () => bandera(pais) },
    ...(opciones.detalle ?? relacion)(pais),
    avisa: opciones.avisa?.(pais),
  });
  const base = conGeneral({
    general: { nombre: t(`${d}.general`), dibujo: () => icono('mundo') },
    delGeneral: opciones.delGeneral,
    deLaLinea: opciones.deLaLinea,
    mirada: () => (propio?.elegida() ? paisId : mirado()),
    mirar: (id) => {
      propio?.elegir(id === paisId);
      if (id !== paisId) mirarRelacion(partida, id);
    },
    grupos: () => {
      // (Cada país sale una vez: en el primero de sus grupos.)
      const puestos = new Set<string>();
      const grupos = opciones.grupos().flatMap(({ id, paises }): GrupoLineas[] => {
        const suyos = paises.filter((x) => !puestos.has(x));
        suyos.forEach((x) => puestos.add(x));
        return suyos.length ? [{ id, titulo: t(`${d}.${id}`), lineas: suyos.map(linea) }] : [];
      });
      const m = mirado();
      return [
        ...(propio
          ? [
              {
                id: 'propio',
                lineas: [
                  {
                    ...{ id: paisId, nombre: t(`${d}.propio`), dibujo: () => bandera(paisId) },
                    avisa: propio.avisa(),
                  },
                ],
              },
            ]
          : []),
        ...(puestos.has(m)
          ? []
          : [{ id: 'escogido', titulo: t(`${d}.escogido`), lineas: [linea(m)] }]),
        ...grupos,
      ];
    },
    otras: {
      texto: t(`${d}.otro`),
      opciones: () =>
        relacionesDe(partida, paisId)
          .map(({ pais }): [string, string] => [pais, nombrePais(pais)])
          .sort((x, y) => x[1].localeCompare(y[1], 'es')),
    },
  });
  ponerDesplegable(elemento, base);
  return base;
}
/** El que espera que se le conteste, si es de lo que se ve en esta sección. */
const espera = (partida: Partida, visitas: boolean) => (pais: string) => {
  const x = partida.paises[partida.jugador.paisId]?.diplomacia?.invitacion;
  const deVisitas = x?.clase === 'visita' || x?.clase === 'cumbre';
  return x?.de === pais && deVisitas === visitas ? t(`${d}.espera`) : undefined;
};
const cercanos = (partida: Partida): string[] =>
  relacionesDe(partida, partida.jugador.paisId)
    .filter((x) => x.puntos > 0)
    .slice(0, CUANTOS)
    .map((x) => x.pais);
const alejados = (partida: Partida): string[] =>
  relacionesDe(partida, partida.jugador.paisId)
    .filter((x) => x.puntos < 0)
    .slice(-CUANTOS)
    .reverse()
    .map((x) => x.pais);

/** Mundo › Diplomacia, Mundo › Pactos y conflictos, y los servicios secretos. */
function losPaises(partida: Partida): void {
  const { paisId } = partida.jugador;
  dePaises(partida, 'diplomacia', {
    delGeneral: ['relaciones', 'imagen', 'visitas', 'cumbres'],
    deLaLinea: ['pais', 'acciones'],
    grupos: () => [
      { id: 'prioritarios', paises: prioritariosDe(partida, paisId) },
      { id: 'cercanos', paises: cercanos(partida) },
      { id: 'alejados', paises: alejados(partida) },
    ],
    avisa: espera(partida, true),
  });
  dePaises(partida, 'pactos', {
    delGeneral: ['vigor', 'conflictos'],
    deLaLinea: ['pactos', 'presion'],
    grupos: () => {
      const tensos = Object.keys(partida.paises)
        .filter((x) => x !== paisId && tensionEntre(partida, paisId, x))
        .sort((x, y) => tensionEntre(partida, paisId, y) - tensionEntre(partida, paisId, x));
      const pide = partida.paises[paisId]!.diplomacia?.invitacion;
      return [
        { id: 'tensos', paises: tensos },
        {
          id: 'conPactos',
          paises: [
            ...(pide && espera(partida, false)(pide.de) ? [pide.de] : []),
            ...(partida.paises[paisId]!.diplomacia?.tratos ?? []).map((x) => x.con),
            ...pactosDe(partida, paisId).map((x) => elOtro(x, paisId)),
          ].filter((x, i, todos) => todos.indexOf(x) === i),
        },
        { id: 'prioritarios', paises: prioritariosDe(partida, paisId) },
        { id: 'cercanos', paises: cercanos(partida) },
      ];
    },
    avisa: espera(partida, false),
  });
  const caso = (a: string): string | undefined =>
    partida.paises[paisId]!.secretos?.casos?.some((x) => x.a === a) ? t(`${d}.caso`) : undefined;
  const redes = () => partida.paises[paisId]!.secretos?.redes ?? {};
  const secretos = dePaises(partida, 'secretos', {
    delGeneral: ['servicio', 'donde', 'marcha', 'contra'],
    deLaLinea: (id) => (id === paisId ? ['operaciones'] : ['redes', 'operaciones']),
    grupos: () => [
      {
        id: 'agentes',
        paises: Object.entries(redes())
          .sort((x, y) => y[1].contactos - x[1].contactos)
          .map(([pais]) => pais),
      },
      { id: 'prioritarios', paises: prioritariosDe(partida, paisId) },
      { id: 'alejados', paises: alejados(partida) },
    ],
    detalle: (pais) =>
      redes()[pais] ? { detalle: porCiento(redes()[pais]!.contactos / 100) } : {},
    avisa: caso,
    propio: { avisa: () => caso(paisId), elegida: seMiraDentro, elegir: mirarDentro },
  });
  ponerDesplegable('secretos', {
    ...secretos,
    aPestana: (pestana) => {
      // (Los agentes solo están en otros países.)
      if (pestana === 'redes') mirarDentro(false);
      secretos.aPestana!(pestana);
    },
  });
}

/** Pone los de todas las secciones. */
export function ponerDesplegables(partida: Partida): void {
  lasOrganizaciones(partida);
  losPaises(partida);
}
