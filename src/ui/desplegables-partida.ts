/** Lo que se escoge en la lista del despacho en cada sección de una partida (`desplegables.ts`). */
import { icono } from '../av/iconos';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { mirarElMundo, sociosDe } from '../sim/comercio';
import { solicitudDe } from '../sim/agenda-reuniones';
import { prioritariosDe } from '../sim/decidir-imagen';
import { EXPLOTABLES, type Explotable } from '../sim/explotacion';
import { esMiembro, ORGS, type Org } from '../sim/organizaciones';
import { elOtro, pactosDe } from '../sim/pactos-paises';
import type { Partida } from '../sim/partida';
import { idDelLider, opinionDe, type IdPersonaje } from '../sim/personajes';
import type { Rama } from '../sim/ramas';
import { esMineral } from '../sim/recursos-2010';
import { conTerritorio, creceAlAnio, nombreRegion } from '../sim/regiones';
import { relacionEntre, relacionesDe } from '../sim/relaciones';
import { resumenDeRecursos, type FilaRecurso } from '../sim/resumen-recursos';
import { filasDeRamas } from '../sim/resumen-ramas';
import { tensionEntre } from '../sim/tension';
import { mirarComercio, socioMirado } from './comercio-vista';
import {
  conGeneral,
  GENERAL,
  ponerDesplegable,
  type Desplegable,
  type GrupoLineas,
  type Linea,
} from './desplegables';
import { bandera, elMirado, entero, mirarRelacion } from './diplomacia-vista';
import { mirarEmpresas } from './empresas-recursos-vista';
import { nombreCorto } from './entradas-agenda';
import { nombrePais } from './hechos-vista';
import { mirarMinas } from './minas-vista';
import type { Grupo } from '../sim/grupos';
import { avanceDelPacto } from '../sim/decidir-grupos';
import { sumarMeses } from '../sim/efectos';
import { LUGAR_DE, type Preocupacion } from '../sim/preocupaciones';
import { cambioPorCiento, porCiento, tonoDe } from './gobierno-piezas';
import { claseMirada } from './linea-sociedad';
import { ICONO_PREOCUPACION, nombrePreocupacion } from './nombres-opinion';
import { mirarPreocupacion, porPreocupa, preocupacionMirada } from './opinion-vista';
import { grupoMirado, mirarGrupo, porPeso, tonoDelGrupo } from './grupos-vista';
import { ICONO_GRUPO, nombreGrupo } from './nombres-grupos';
import { laMirada, mirarOrg, siglasDe } from './nombres-organizaciones';
import { ICONO_RAMA, nombreRama } from './nombres-ramas';
import { ICONO_RECURSO, nombreRecurso, recursoMirado } from './nombres-recursos';
import { mirarDentro, seMiraDentro } from './operaciones-vista';
import { ICONO_CLASE, quienEs } from './personajes-piezas';
import { mirarPersonaje, otrosLideres, personajeMirado, personajesDe } from './personajes-vista';
import { mirarPrecios } from './precios-vista';
import { GRUPOS } from './red-sectores';
import { mirarRegion, regionMirada } from './regiones-vista';
import { enPartes, mirarSectores, sectorMirado } from './sectores-vista';
import { faltaElApoyo } from './cargos-vista';
import { emblemaOrg } from './componentes/emblema-org';
import { faltaElVoto } from './votaciones-vista';

/** Mundo › Organizaciones: primero las del país. */
function lasOrganizaciones(partida: Partida): void {
  const o = 'juego.organizaciones.desplegable';
  const { paisId } = partida.jugador;
  const linea = (org: Org): Linea => ({
    ...{ id: org, nombre: siglasDe(org), titulo: t(`juego.organizaciones.orgs.${org}.nombre`) },
    dibujo: () => emblemaOrg(org, 18),
    avisa: partida.propuestasOrg?.some((p) => p.org === org && faltaElVoto(partida, paisId, p))
      ? t(`${o}.vota`)
      : partida.eleccionesOrg?.some(
            (e) => e.org === org && e.que === 'dirige' && faltaElApoyo(partida, paisId, e),
          )
        ? t(`${o}.elecciones`)
        : org === 'ue' && partida.paises[paisId]?.fondos?.mal
          ? t(`${o}.fondos`)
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
    general: general(),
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

// ── Regiones, sectores, recursos, personajes y socios ──

const g = 'juego.desplegables';
/** La primera línea de una sección, con el mismo icono en todas. */
const general = () => ({ nombre: t(`${d}.general`), dibujo: () => icono('mundo') });
const grupoDe = (id: string, lineas: readonly Linea[], cerrado = false): GrupoLineas[] =>
  lineas.length ? [{ id, titulo: t(`${g}.${id}`), lineas, cerrado }] : [];
const porAnio = (n: number): Pick<Linea, 'detalle' | 'tono'> => ({
  detalle: cambioPorCiento(n),
  tono: Math.abs(n) < 0.0005 ? undefined : tonoDe(n),
});

/** Política › Regiones: las que tienen un plan y las demás, con lo que gana o pierde cada una al año. */
function lasRegiones(partida: Partida): void {
  const estado = () => partida.paises[partida.jugador.paisId];
  ponerDesplegable(
    'regiones',
    conGeneral({
      general: general(),
      delGeneral: ['territorio', 'regiones', 'independentismo'],
      deLaLinea: ['region', 'plan'],
      mirada: () => regionMirada(partida),
      mirar: (id) => mirarRegion(partida, id),
      grupos: () => {
        const suyo = estado();
        if (!conTerritorio(suyo)) return [];
        const crece = creceAlAnio(suyo);
        const { regiones, planes } = suyo.territorio;
        const conPlan = new Set(planes.map((x) => x.region));
        const lineas = Object.keys(regiones)
          .sort((x, y) => nombreRegion(x).localeCompare(nombreRegion(y), 'es'))
          .map((id) => ({
            ...{ id, nombre: nombreRegion(id) },
            ...porAnio(crece[id]!),
          }));
        return [
          ...grupoDe(
            'conPlan',
            lineas.filter((x) => conPlan.has(x.id)),
          ),
          ...grupoDe(
            conPlan.size ? 'sinPlan' : 'regiones',
            lineas.filter((x) => !conPlan.has(x.id)),
          ),
        ];
      },
    }),
  );
}

/** Economía › Sectores: los veintiocho, en sus tres grupos, con lo que pesa cada uno. */
function losSectores(partida: Partida): void {
  ponerDesplegable(
    'sectores',
    conGeneral({
      general: general(),
      delGeneral: ['sectores', 'planes', 'red', 'empresas', 'inversion'],
      deLaLinea: ['sector'],
      mirada: () => sectorMirado(partida).rama,
      mirar: (id) => mirarSectores(partida, sectorMirado(partida).pais, id as Rama),
      grupos: () => {
        const filas = new Map(
          filasDeRamas(partida, sectorMirado(partida).pais).map((f) => [f.rama, f]),
        );
        return (Object.entries(GRUPOS) as [string, readonly Rama[]][]).flatMap(([id, ramas]) =>
          grupoDe(
            id,
            ramas
              .flatMap((rama) => filas.get(rama) ?? [])
              .sort((x, y) => y.valor - x.valor)
              .map((f) => ({
                ...{ id: f.rama, nombre: nombreRama(f.rama) },
                dibujo: () => icono(ICONO_RAMA[f.rama]),
                detalle: enPartes(f.parte),
                avisa: f.parado > 0 ? t(`${g}.parado`) : undefined,
              })),
            true,
          ),
        );
      },
    }),
  );
}

/** Economía › Recursos: los que tiene el país y los demás, que solo se compran. */
function losRecursos(partida: Partida): void {
  const { paisId } = partida.jugador;
  const suyos = (): FilaRecurso[] =>
    resumenDeRecursos(partida, paisId)
      .filter((f) => (EXPLOTABLES as readonly string[]).includes(f.que))
      .sort((x, y) => y.vale - x.vale || y.mundoQueda - x.mundoQueda);
  const linea = (que: Explotable, detalle?: string): Linea => ({
    ...{ id: que, nombre: nombreRecurso(que), dibujo: () => icono(ICONO_RECURSO[que]) },
    ...(detalle ? { detalle } : {}),
  });
  ponerDesplegable(
    'recursos',
    conGeneral({
      general: general(),
      delGeneral: ['minas', 'campo', 'empresas', 'precios'],
      deLaLinea: (que) => {
        const tiene = suyos().some((f) => f.que === que);
        // (El petróleo y el gas se sacan en «Infraestructuras › Energía».)
        return [...(tiene ? [...(esMineral(que) ? ['mina'] : []), 'dueno'] : []), 'precio'];
      },
      mirada: () => recursoMirado(partida) ?? suyos()[0]?.que ?? 'petroleo',
      mirar: (id) => {
        const que = id as Explotable;
        mirarMinas(partida);
        mirarEmpresas(partida);
        mirarPrecios(partida, que);
      },
      grupos: () => {
        const tiene = suyos();
        return [
          ...grupoDe(
            'suyos',
            tiene.map((f) =>
              linea(f.que as Explotable, f.vale >= 1e5 ? dolares(f.vale) : undefined),
            ),
          ),
          ...grupoDe(
            'faltan',
            EXPLOTABLES.filter((que) => !tiene.some((f) => f.que === que)).map((que) => linea(que)),
            true,
          ),
        ];
      },
    }),
  );
}

/** Gobierno › Reuniones: con quién se puede hablar, con lo que piensa del Gobierno (de 0 a 100). */
function losPersonajes(partida: Partida): void {
  const grupos = ['pais', 'gobierno', 'mundo'] as const;
  ponerDesplegable(
    'reuniones',
    conGeneral({
      general: general(),
      delGeneral: ['agenda', 'compromisos', 'personajes'],
      deLaLinea: ['personaje'],
      mirada: () => personajeMirado(partida)?.id ?? GENERAL,
      mirar: (id) => mirarPersonaje((id in partida.paises ? idDelLider(id) : id) as IdPersonaje),
      grupos: () => {
        const pide = solicitudDe(partida)?.con;
        return grupos.flatMap((id) =>
          grupoDe(
            `personajes_${id}`,
            personajesDe(partida, id).map((x) => {
              const quien = quienEs(x);
              const opinion = Math.round(opinionDe(partida, x));
              return {
                ...{ id: x.id, nombre: nombreCorto(x.id), titulo: quien.nombre },
                dibujo: () => (x.clase === 'lider' ? bandera(x.pais) : icono(ICONO_CLASE[x.clase])),
                ...{ detalle: String(opinion), tono: tonoDe(Math.trunc((opinion - 50) / 15)) },
                avisa: pide === x.id ? t(`${g}.pideHablar`) : undefined,
              };
            }),
            id !== 'pais',
          ),
        );
      },
      otras: { texto: t(`${d}.otro`), opciones: () => otrosLideres(partida) },
    }),
  );
}
/** Economía › Comercio: a quién se le vende más y a quién se le compra más. */
function losSociosDelPais(partida: Partida): void {
  const { paisId } = partida.jugador;
  const socios = () => {
    const x = sociosDe(partida, paisId, mirarElMundo(partida));
    return { vende: x?.vende ?? 1, compra: x?.compra ?? 1, lista: x?.lista ?? [] };
  };
  ponerDesplegable(
    'comercio',
    conGeneral({
      general: general(),
      delGeneral: ['resumen', 'mundial', 'contratos', 'encargos', 'reservas', 'socios'],
      deLaLinea: ['socio'],
      mirada: () => socioMirado(partida),
      mirar: (socio) => mirarComercio(partida, { socio }),
      grupos: () => {
        const suyos = socios();
        const los = (que: 'vende' | 'compra') =>
          [...suyos.lista].sort((x, y) => y[que] - x[que]).slice(0, CUANTOS);
        const linea =
          (que: 'vende' | 'compra') =>
          (x: (typeof suyos.lista)[number]): Linea => ({
            ...{ id: x.pais, nombre: nombrePais(x.pais), dibujo: () => bandera(x.pais) },
            detalle: porCiento(x[que] / Math.max(1, suyos[que])),
          });
        const clientes = los('vende');
        const ids = new Set(clientes.map((x) => x.pais));
        const proveedores = los('compra').filter((x) => !ids.has(x.pais));
        proveedores.forEach((x) => ids.add(x.pais));
        const mirado = suyos.lista.find((x) => x.pais === socioMirado(partida));
        return [
          ...(mirado && !ids.has(mirado.pais) ? grupoDe('escogido', [linea('vende')(mirado)]) : []),
          ...grupoDe('clientes', clientes.map(linea('vende'))),
          ...grupoDe('proveedores', proveedores.map(linea('compra'))),
        ];
      },
      otras: {
        texto: t(`${d}.otro`),
        opciones: () =>
          socios()
            .lista.map(({ pais }): [string, string] => [pais, nombrePais(pais)])
            .sort((x, y) => x[1].localeCompare(y[1], 'es')),
      },
    }),
  );
}

/** ¿Queda poco para cumplir algo pactado con un grupo, y aún falta? */
const acabaElPlazo = (partida: Partida, grupo: Grupo): boolean =>
  (partida.paises[partida.jugador.paisId]?.grupos?.pactos ?? []).some(
    (x) =>
      x.con === grupo &&
      x.hasta <= sumarMeses(partida.fecha, 2) &&
      avanceDelPacto(partida, partida.jugador.paisId, x) < 1,
  );
/** Cómo empiezan las líneas de lo que preocupa, para no confundirlas con los grupos. */
const TEMA = 'tema-';
/** Política › Sociedad: lo que más preocupa y los grupos sociales, primero los que más pesan. */
function losGrupos(partida: Partida): void {
  const { paisId } = partida.jugador;
  const linea = (grupo: Grupo): Linea => {
    const n = partida.paises[paisId]?.grupos?.contento[grupo] ?? 50;
    return {
      ...{ id: grupo, nombre: nombreGrupo(grupo) },
      dibujo: () => icono(ICONO_GRUPO[grupo]),
      ...{ detalle: String(Math.round(n)), tono: tonoDelGrupo(n) },
      avisa: acabaElPlazo(partida, grupo) ? t('juego.grupos.desplegable.plazo') : undefined,
    };
  };
  const nombran = (p: Preocupacion): number =>
    partida.paises[paisId]?.opinion?.nombran[LUGAR_DE[p]] ?? 0;
  const deTema = (p: Preocupacion): Linea => ({
    ...{ id: `${TEMA}${p}`, nombre: nombrePreocupacion(p) },
    dibujo: () => icono(ICONO_PREOCUPACION[p]),
    detalle: porCiento(nombran(p)),
  });
  /** Los seis primeros, y el que se está mirando. */
  const losTemas = (): Preocupacion[] => {
    const primeros = porPreocupa(partida).slice(0, 6);
    const este = preocupacionMirada(partida);
    return claseMirada() === 'grupo' || primeros.includes(este) ? primeros : [...primeros, este];
  };
  ponerDesplegable(
    'sociedad',
    conGeneral({
      general: general(),
      delGeneral: ['grupos', 'temas', 'popularidad', 'medios'],
      deLaLinea: (id) => (id.startsWith(TEMA) ? ['preocupa', 'hablar'] : ['grupo', 'gestos']),
      mirada: () =>
        claseMirada() === 'tema' ? `${TEMA}${preocupacionMirada(partida)}` : grupoMirado(partida),
      mirar: (id) =>
        id.startsWith(TEMA)
          ? mirarPreocupacion(partida, id.slice(TEMA.length) as Preocupacion)
          : mirarGrupo(partida, id as Grupo),
      grupos: () => {
        const todos = porPeso(partida);
        const d = 'juego.grupos.desplegable';
        return [
          {
            id: 'temas',
            titulo: t('juego.opinion.desplegable.temas'),
            lineas: losTemas().map(deTema),
          },
          { id: 'mas', titulo: t(`${d}.mas`), lineas: todos.slice(0, 8).map(linea) },
          { id: 'menos', titulo: t(`${d}.menos`), lineas: todos.slice(8).map(linea) },
        ];
      },
    }),
  );
}

/** Pone los de todas las secciones. */
export function ponerDesplegables(partida: Partida): void {
  lasOrganizaciones(partida);
  losPaises(partida);
  lasRegiones(partida);
  losSectores(partida);
  losGrupos(partida);
  losRecursos(partida);
  losPersonajes(partida);
  losSociosDelPais(partida);
}
