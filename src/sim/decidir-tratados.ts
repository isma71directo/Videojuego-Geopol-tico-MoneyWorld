/**
 * Lo que se decide sobre los tratados de libre comercio y las sanciones (Fase 57, tarea f57-t3), y lo que hacen los demás
 * países. Un tratado se abre, se negocia por capítulos, se firma y lo vota el Parlamento. En una unión aduanera se vota entre sus
 * países si se abre, si se firma y a quién se sanciona. Las cuentas están en negociar-tratados.ts y en decidir-sanciones.ts.
 * Parámetros en config/tratados.json. Motor puro, sin interfaz.
 */
import { conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { conComercio } from './comercio';
import aranceles from './config/aranceles.json';
import config from './config/tratados.json';
import {
  anotar,
  cabezaDe,
  contarUnion,
  esMia,
  nuevaId,
  preverUnion,
  yoSoy,
  type PrevisionVoto,
} from './decidir-aranceles';
import type { HechoComercio } from './decidir-comercio';
import {
  aQuienSancionarian,
  datosDeLaSancion,
  mesDeSanciones,
  preverSancion,
  sancionar,
  sancionDe,
} from './decidir-sanciones';
import { sumarDias, sumarMeses } from './efectos';
import {
  algoAbierto,
  APERTURAS,
  CAPITULOS,
  eraDe2010,
  hayTratado,
  NIVELES_SANCION,
  type Apertura,
  type Capitulo,
  type Capitulos,
  type MotivoSancion,
  type NivelSancion,
} from './libre-comercio';
import type { Sistema } from './motor';
import {
  abrirMesa,
  aMedias,
  claveDe,
  conQuienTratar,
  estaCerrado,
  impideAbrir,
  loQueQuiere,
  preverTratado,
  preverVotoTratado,
  probabilidadDeAbrir,
  probabilidadDeCeder,
  type Negociacion,
  type PideTratado,
} from './negociar-tratados';
import { contarVotos, recordar as recordarVoto } from './parlamento';
import type { Partida } from './partida';
import { apuntarEntreAduanas } from './relaciones';
import {
  aduanaDe,
  decidePorSuCuenta,
  esUnionAduanera,
  paisesDeLaAduana,
  type UnionAduanera,
} from './tratados';

const { abrir: A, rondas: R, romper: B, union: U, ia: I } = config;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);

/** Lo que se vota en una unión aduanera, aparte de los aranceles. */
export type QueSePropone =
  | { hace: 'abrir'; con: string }
  | { hace: 'firmar'; con: string; abre: Capitulos }
  | { hace: 'romper'; con: string }
  | { hace: 'sancionar'; con: string; nivel: 0 | NivelSancion; motivo?: MotivoSancion };
export interface Propuesta {
  id: string;
  union: UnionAduanera;
  pide: string;
  que: QueSePropone;
  fecha: string;
  /** Lo que votará el país del jugador (sin decidir, no cuenta a favor). */
  voto?: boolean;
}
export type AccionTratados =
  /** Pedir a otro que se siente a negociar. */
  | { abre: string }
  /** Contestar a quien lo pide. */
  | { contesta: string; si: boolean }
  /** Lo que se pide en un capítulo, aceptar todo lo que pide el otro, o levantarse de la mesa. */
  | { pide: string; capitulo: Capitulo; apertura: Apertura }
  | { acepta: string }
  | { deja: string }
  /** Con todo cerrado: firmarlo y llevarlo al Parlamento. */
  | { firma: string }
  | { rompe: string }
  | { sanciona: string; nivel: 0 | NivelSancion }
  | { vota: string; favor: boolean };

const hecho = (partida: Partida, con: string, mas: HechoComercio = {}): HechoComercio => ({
  con,
  ...(esUnionAduanera(aduanaDe(partida, yoSoy(partida)))
    ? { union: aduanaDe(partida, yoSoy(partida)) }
    : {}),
  tratado: true,
  ...mas,
});
const recordarA = (
  partida: Partida,
  de: string,
  con: string,
  tipo: 'tratado' | 'tratadoNo' | 'tratadoRoto',
): void => {
  const { puntos, meses } = config.recuerdos[tipo];
  apuntarEntreAduanas(partida, de, con, { tipo, puntos, meses });
};

// ── La mesa ──

const laDe = (partida: Partida, id: string): Negociacion | undefined =>
  partida.negociaciones?.find((n) => n.id === id);
function cerrarMesa(partida: Partida, n: Negociacion): void {
  partida.negociaciones = partida.negociaciones!.filter((x) => x !== n);
  if (!partida.negociaciones.length) delete partida.negociaciones;
}
/** No se puede volver a hablar de ello en unos meses. */
function dejarPasar(partida: Partida, a: string, b: string, meses: number): void {
  partida.sinTrato = { ...partida.sinTrato, [claveDe(a, b)]: sumarMeses(partida.fecha, meses) };
}
/** Un tratado entra en vigor. */
export function ponerTratado(partida: Partida, a: string, b: string, abre: Capitulos): void {
  const par = claveDe(a, b);
  const rotos = partida.rotos?.filter((x) => claveDe(...x.entre) !== par);
  if (rotos?.length) partida.rotos = rotos;
  else delete partida.rotos;
  partida.tratados = [
    ...(partida.tratados ?? []).filter((x) => claveDe(...x.entre) !== par),
    { entre: [a, b], desde: partida.fecha, abre: { ...abre } },
  ];
}
function romperTratado(partida: Partida, a: string, b: string): void {
  const par = claveDe(a, b);
  const quedan = partida.tratados?.filter((x) => claveDe(...x.entre) !== par);
  if (quedan?.length) partida.tratados = quedan;
  else delete partida.tratados;
  if (eraDe2010(partida, a, b)) {
    partida.rotos = [...(partida.rotos ?? []), { entre: [a, b], desde: partida.fecha }];
  }
  dejarPasar(partida, a, b, B.meses);
}

// ── En una unión ──

/** Lo que le gusta una propuesta a un país de la unión (por encima de 0, a favor). */
export function gustaPropuesta(partida: Partida, pais: string, que: QueSePropone): number {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return -1;
  if (que.hace === 'sancionar') {
    const p = preverSancion(partida, pais, que.con, que.nivel);
    const pierde =
      -(p.ventas + p.compras) / Math.max(1, estado.economia.pib * estado.economia.nivelPrecios);
    return que.nivel ? (que.motivo ? U.sanciona : -U.sanciona) - U.dano * pierde : U.sanciona;
  }
  const abre =
    que.hace === 'firmar'
      ? que.abre
      : que.hace === 'romper'
        ? null
        : aMedias(
            loQueQuiere(partida, aduanaDe(partida, pais), que.con),
            loQueQuiere(partida, que.con, aduanaDe(partida, pais)),
          );
  const p = preverTratado(partida, pais, que.con, abre);
  const vende = p.ventas / Math.max(1, estado.economia.pib * estado.economia.nivelPrecios);
  return U.base * (que.hace === 'romper' ? -1 : 1) + 0.12 * p.gusto + U.vende * vende;
}
export const preverPropuesta = (
  partida: Partida,
  pais: string,
  que: QueSePropone,
): PrevisionVoto | null => {
  const union = aduanaDe(partida, pais);
  return esUnionAduanera(union)
    ? preverUnion(partida, union, (id) => gustaPropuesta(partida, id, que), pais, U.azar)
    : null;
};
/** Lo que cuenta la noticia de una propuesta. */
export const datosDeLaPropuesta = ({
  union,
  que,
  pide,
  fecha,
}: Pick<Propuesta, 'union' | 'que' | 'pide' | 'fecha'>): HechoComercio => ({
  con: que.con,
  tratado: true,
  union,
  hace: que.hace,
  pide,
  fecha,
  ...(que.hace === 'sancionar'
    ? {
        sancion: {
          de: union,
          a: que.con,
          nivel: que.nivel,
          ...(que.motivo ? { motivo: que.motivo } : {}),
        },
      }
    : {}),
});
/** Se lleva algo a la votación de una unión. */
function proponer(
  partida: Partida,
  union: UnionAduanera,
  pide: string,
  que: QueSePropone,
): Acontecimiento | null {
  const p: Propuesta = {
    id: nuevaId(partida),
    union,
    pide,
    que,
    fecha: sumarMeses(partida.fecha, aranceles.voto.meses),
  };
  const yo = yoSoy(partida);
  if (pide === yo) p.voto = true;
  partida.propuestas = [...(partida.propuestas ?? []), p];
  if (!esMia(partida, union)) return null;
  return anotar(partida, yo, 'propuestaPide', datosDeLaPropuesta(p), { aviso: pide !== yo });
}
const yaSePropone = (partida: Partida, union: string, con: string): boolean =>
  Boolean(partida.propuestas?.some((p) => p.union === union && p.que.con === con));
/** Llega el día: se cuentan los votos y se hace lo que salga. */
function votarPropuesta(partida: Partida, p: Propuesta, azar: Azar): void {
  const { que, union } = p;
  const cuenta = contarUnion(partida, p, (id) => gustaPropuesta(partida, id, que), azar, U.azar);
  const mia = esMia(partida, union);
  if (mia) {
    anotar(
      partida,
      yoSoy(partida),
      'propuestaVota',
      { ...datosDeLaPropuesta(p), ...cuenta },
      { intensidad: 3, aviso: true, importante: p.pide === yoSoy(partida) },
    );
  }
  if (que.hace === 'abrir') {
    if (cuenta.gana) sentarse(partida, union, que.con, azar);
    else dejarPasar(partida, union, que.con, A.meses);
    return;
  }
  if (que.hace === 'firmar') {
    const n = partida.negociaciones?.find((x) => claveDe(...x.entre) === claveDe(union, que.con));
    if (n) cerrarMesa(partida, n);
    if (!cuenta.gana) {
      dejarPasar(partida, union, que.con, A.meses);
      return;
    }
    enVigor(partida, union, que.con, que.abre);
    return;
  }
  if (!cuenta.gana) return;
  if (que.hace === 'romper') {
    romperTratado(partida, union, que.con);
    recordarA(partida, union, que.con, 'tratadoRoto');
  } else sancionar(partida, union, que.con, que.nivel, azar, que.motivo ?? null);
}
/** Entra en vigor y se cuenta, en el país del jugador o en el que lo firma. */
function enVigor(partida: Partida, a: string, b: string, abre: Capitulos): void {
  ponerTratado(partida, a, b, abre);
  const mio = esMia(partida, a) || esMia(partida, b);
  const yo = yoSoy(partida);
  recordarA(partida, a, b, 'tratado');
  anotar(
    partida,
    mio ? yo : cabezaDe(partida, a),
    'tratadoFirmado',
    {
      con: esMia(partida, b) ? a : b,
      tratado: true,
      ...(esUnionAduanera(esMia(partida, b) ? b : a) ? { union: esMia(partida, b) ? b : a } : {}),
    },
    { intensidad: 3, aviso: mio, importante: mio },
  );
}

// ── Decidir ──

/** Se le pide a otro que se siente: acepta o no, según lo que gane y lo que opine. */
function sentarse(partida: Partida, mia: string, con: string, azar: Azar): Acontecimiento | null {
  const pais = esMia(partida, mia) ? yoSoy(partida) : cabezaDe(partida, mia);
  const abre = aMedias(loQueQuiere(partida, mia, con), loQueQuiere(partida, con, mia));
  const { suyo } = preverTratado(partida, pais, con, abre);
  const acepta = azar.probabilidad(probabilidadDeAbrir(partida, pais, con, suyo));
  const cuenta = esMia(partida, mia);
  if (!acepta) {
    dejarPasar(partida, mia, con, A.meses);
    return cuenta ? anotar(partida, pais, 'tratadoNo', hecho(partida, con)) : null;
  }
  const n = abrirMesa(partida, nuevaId(partida), mia, con);
  return cuenta
    ? anotar(partida, pais, 'tratadoAbre', hecho(partida, con, { fecha: n.proxima }))
    : null;
}
/** Abre la mesa con un país con el que ya se ha hablado (en una reunión de líderes). */
export function abrirPorAcuerdo(partida: Partida, con: string): Acontecimiento | null {
  const yo = yoSoy(partida);
  const suya = aduanaDe(partida, con);
  const no = impideAbrir(partida, yo, suya);
  if ((no && no !== 'pronto') || esUnionAduanera(aduanaDe(partida, yo))) return null;
  const n = abrirMesa(partida, nuevaId(partida), aduanaDe(partida, yo), suya, R.animo + 20);
  return anotar(partida, yo, 'tratadoAbre', hecho(partida, suya, { fecha: n.proxima }));
}

export function decidirTratados(
  partida: Partida,
  pais: string,
  accion: AccionTratados,
  azar: Azar,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !conDatos(estado)) return null;
  const mia = aduanaDe(partida, pais);
  const union = esUnionAduanera(mia) ? mia : null;
  if ('abre' in accion) {
    const con = accion.abre;
    if (impideAbrir(partida, pais, con)) return null;
    if (!union) return sentarse(partida, mia, con, azar);
    if (yaSePropone(partida, union, con)) return null;
    return proponer(partida, union, pais, { hace: 'abrir', con });
  }
  if ('rompe' in accion) {
    const con = accion.rompe;
    if (con === mia || aduanaDe(partida, con) !== con || !hayTratado(partida, mia, con))
      return null;
    if (!decidePorSuCuenta(con) || !decidePorSuCuenta(mia)) return null;
    if (union) {
      return yaSePropone(partida, union, con)
        ? null
        : proponer(partida, union, pais, { hace: 'romper', con });
    }
    const { gusto } = preverTratado(partida, pais, con, null);
    romperTratado(partida, mia, con);
    recordarA(partida, mia, con, 'tratadoRoto');
    return anotar(partida, pais, 'tratadoRoto', hecho(partida, con), {
      intensidad: 3,
      popularidad: gusto,
    });
  }
  if ('sanciona' in accion) {
    const { sanciona: a, nivel } = accion;
    if (nivel !== 0 && !NIVELES_SANCION.includes(nivel)) return null;
    const p = preverSancion(partida, pais, a, nivel);
    if (p.no) return null;
    const motivo = p.motivo ?? undefined;
    if (union) {
      return yaSePropone(partida, union, a)
        ? null
        : proponer(partida, union, pais, {
            hace: 'sancionar',
            con: a,
            nivel,
            ...(motivo ? { motivo } : {}),
          });
    }
    const antes = sancionDe(partida, mia, a);
    sancionar(partida, mia, a, nivel, azar);
    return anotar(
      partida,
      pais,
      nivel ? 'sancionPuesta' : 'sancionQuitada',
      datosDeLaSancion(partida, { de: mia, a, nivel: nivel || antes!.nivel, motivo }, pais),
      { intensidad: 3, popularidad: p.gusto },
    );
  }
  if ('vota' in accion) {
    const p = partida.propuestas?.find((x) => x.id === accion.vota && x.union === mia);
    if (!p || p.pide === pais || typeof accion.favor !== 'boolean') return null;
    p.voto = accion.favor;
    return anotar(partida, pais, 'propuestaVoto', {
      ...datosDeLaPropuesta(p),
      gana: accion.favor,
    });
  }
  // Lo que se hace en la mesa: solo quien negocia por su cuenta.
  if (union || 'firma' in accion) return null;
  const id =
    'contesta' in accion
      ? accion.contesta
      : 'pide' in accion
        ? accion.pide
        : 'acepta' in accion
          ? accion.acepta
          : accion.deja;
  const n = laDe(partida, id);
  if (!n || n.entre[0] !== mia) return null;
  const con = n.entre[1];
  if ('contesta' in accion) {
    if (!n.espera) return null;
    if (!accion.si) {
      cerrarMesa(partida, n);
      dejarPasar(partida, mia, con, A.meses);
      recordarA(partida, mia, con, 'tratadoNo');
      return anotar(partida, pais, 'tratadoDejado', hecho(partida, con));
    }
    delete n.espera;
    n.proxima = sumarMeses(partida.fecha, R.meses);
    return anotar(partida, pais, 'tratadoAbre', hecho(partida, con, { fecha: n.proxima }));
  }
  if (n.espera) return null;
  if ('deja' in accion) {
    cerrarMesa(partida, n);
    dejarPasar(partida, mia, con, A.meses);
    recordarA(partida, mia, con, 'tratadoNo');
    return anotar(partida, pais, 'tratadoDejado', hecho(partida, con));
  }
  if (n.hasta) return null;
  if ('acepta' in accion) {
    n.pide = { ...n.quiere };
    cerrarLoIgual(n);
    return estaCerrado(n)
      ? todoCerrado(partida, n)
      : anotar(partida, pais, 'tratadoRonda', hecho(partida, con, { capitulos: [...n.cerrados] }));
  }
  const { capitulo, apertura } = accion;
  if (
    !CAPITULOS.includes(capitulo) ||
    !APERTURAS.includes(apertura) ||
    n.cerrados.includes(capitulo) ||
    n.pide[capitulo] === apertura
  ) {
    return null;
  }
  n.pide[capitulo] = apertura;
  // (Se cierra en la ronda; lo que se pide se puede cambiar hasta entonces.)
  return anotar(partida, pais, 'tratadoPide', hecho(partida, con, { capitulos: [capitulo] }), {
    intensidad: 1,
  });
}
/** Cierra los capítulos en los que ya se pide lo mismo. */
function cerrarLoIgual(n: Negociacion): Capitulo[] {
  const nuevos = CAPITULOS.filter((c) => !n.cerrados.includes(c) && n.pide[c] === n.quiere[c]);
  n.cerrados = [...n.cerrados, ...nuevos];
  return nuevos;
}
/** Todos los capítulos cerrados: hay que firmar (o no se abre nada, y se acaba). */
function todoCerrado(partida: Partida, n: Negociacion): Acontecimiento | null {
  const [mia, con] = n.entre;
  if (!algoAbierto(n.pide)) return fracasa(partida, n);
  if (esMia(partida, mia) && !esUnionAduanera(mia)) {
    n.hasta = sumarMeses(partida.fecha, R.firma);
    n.proxima = n.hasta;
    return anotar(
      partida,
      yoSoy(partida),
      'tratadoListo',
      hecho(partida, con, { fecha: n.hasta }),
      { intensidad: 3, aviso: true, importante: true },
    );
  }
  n.hasta = sumarMeses(partida.fecha, R.firma);
  n.proxima = n.hasta;
  if (esUnionAduanera(mia)) {
    return proponer(partida, mia, cabezaDe(partida, mia), {
      hace: 'firmar',
      con,
      abre: { ...n.pide },
    });
  }
  cerrarMesa(partida, n);
  enVigor(partida, mia, con, n.pide);
  return null;
}
function fracasa(partida: Partida, n: Negociacion): Acontecimiento | null {
  const [mia, con] = n.entre;
  cerrarMesa(partida, n);
  dejarPasar(partida, mia, con, A.meses);
  if (!esMia(partida, mia)) return null;
  return anotar(partida, yoSoy(partida), 'tratadoFracasa', hecho(partida, con), {
    intensidad: 2,
    aviso: true,
    importante: true,
  });
}

// ── El Parlamento ──

/** Lo que se lleva al Parlamento, si ya está todo cerrado. */
export function pideDe(partida: Partida, id: string): PideTratado | null {
  const n = laDe(partida, id);
  const yo = yoSoy(partida);
  if (!n?.hasta || n.espera || n.entre[0] !== yo) return null;
  const { gusto } = preverTratado(partida, yo, n.entre[1], n.pide);
  return { con: n.entre[1], abre: { ...n.pide }, gusto };
}
/** Se vota un tratado (o se aprueba por decreto); si sale, lo tiene que votar también el otro Parlamento. */
export function votarTratado(
  partida: Partida,
  pais: string,
  pide: PideTratado,
  azar: Azar,
  { fecha = partida.fecha, campana = 0 }: { fecha?: string; campana?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  const mia = aduanaDe(partida, pais);
  if (!conDatos(estado) || hayTratado(partida, mia, pide.con)) return null;
  const { camara } = estado;
  const prevision = camara?.vota ? preverVotoTratado(estado, pide, { campana }) : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && prevision) recordarVoto(camara, 0, votos.aprobada);
  const votacion = {
    escanos: camara?.escanos ?? 0,
    ...votos,
    ...(prevision ? {} : { decreto: true as const }),
    cambios: [],
    dinero: 0,
    ley: 'tratado' as const,
  };
  const elOtro = votos.aprobada && azar.probabilidad(I.otros);
  const tipo = !votos.aprobada ? 'tratadoRechazado' : elOtro ? 'tratadoFirmado' : 'tratadoSinVotos';
  if (votos.aprobada) {
    const n = partida.negociaciones?.find((x) => claveDe(...x.entre) === claveDe(mia, pide.con));
    if (n) cerrarMesa(partida, n);
    if (elOtro) {
      ponerTratado(partida, mia, pide.con, pide.abre);
      recordarA(partida, mia, pide.con, 'tratado');
    } else dejarPasar(partida, mia, pide.con, A.meses);
  }
  const contado = anotar(partida, pais, tipo, hecho(partida, pide.con), {
    intensidad: 3,
    aviso: true,
    importante: true,
    popularidad: elOtro ? pide.gusto : !votos.aprobada ? (prevision?.siSePierde ?? 0) : 0,
  });
  contado.votacion = votacion;
  contado.fecha = fecha;
  return contado;
}

// ── Cada día y cada mes ──

/** Una ronda: cada parte se acerca o no en cada capítulo, y se cierran los que ya piden lo mismo. */
function ronda(partida: Partida, n: Negociacion, azar: Azar): void {
  const [mia, con] = n.entre;
  const delJugador = esMia(partida, mia) && !esUnionAduanera(mia);
  n.ronda += 1;
  const hacia = (de: Apertura, a: Apertura): Apertura => (de + Math.sign(a - de)) as Apertura;
  for (const c of CAPITULOS) {
    if (n.cerrados.includes(c) || n.pide[c] === n.quiere[c]) continue;
    if (azar.probabilidad(probabilidadDeCeder(partida, n, c))) {
      n.quiere[c] = hacia(n.quiere[c], n.pide[c]);
    }
    if (delJugador || n.pide[c] === n.quiere[c]) continue;
    if (azar.probabilidad(probabilidadDeCeder(partida, n, c, 0))) {
      n.pide[c] = hacia(n.pide[c], n.quiere[c]);
    }
  }
  const nuevos = cerrarLoIgual(n);
  n.animo = Math.min(100, n.animo + (nuevos.length ? R.cierra * nuevos.length : R.nada));
  if (estaCerrado(n)) {
    todoCerrado(partida, n);
    return;
  }
  if (n.animo <= 0 || n.ronda >= R.maximas) {
    fracasa(partida, n);
    return;
  }
  n.proxima = sumarMeses(partida.fecha, R.meses);
  if (!esMia(partida, mia)) return;
  anotar(
    partida,
    yoSoy(partida),
    'tratadoRonda',
    hecho(partida, con, { capitulos: nuevos, ronda: n.ronda, fecha: n.proxima }),
    { intensidad: 1, aviso: delJugador },
  );
}
function dia(partida: Partida, azar: Azar): void {
  const { fecha } = partida;
  const hoy = (partida.propuestas ?? []).filter((p) => p.fecha <= fecha);
  if (hoy.length) {
    partida.propuestas = partida.propuestas!.filter((p) => p.fecha > fecha);
    if (!partida.propuestas.length) delete partida.propuestas;
    for (const p of hoy) votarPropuesta(partida, p, azar);
  }
  for (const n of [...(partida.negociaciones ?? [])]) {
    if (n.espera) {
      if (n.espera > fecha) continue;
      cerrarMesa(partida, n);
      dejarPasar(partida, ...n.entre, A.meses);
    } else if (n.hasta) {
      if (n.hasta < fecha) fracasa(partida, n);
    } else if (n.proxima <= fecha) ronda(partida, n, azar);
  }
}
/** Los demás también firman tratados; alguno se lo pide al jugador, y en su unión se votan. */
function losDemas(partida: Partida, azar: Azar): void {
  const yo = yoSoy(partida);
  const mia = aduanaDe(partida, yo);
  const union = esUnionAduanera(mia) ? mia : null;
  const ocupada = partida.negociaciones?.some((n) => n.entre.includes(mia));
  if (azar.probabilidad(union ? I.enLaUnion : I.pide) && !ocupada) {
    const [con] = barajados(conQuienTratar(partida, yo, 8), azar);
    if (con && union && !yaSePropone(partida, union, con)) {
      const quieren = paisesDeLaAduana(partida, union).filter(
        (id) => id !== yo && gustaPropuesta(partida, id, { hace: 'abrir', con }) > 0,
      );
      if (quieren.length) proponer(partida, union, azar.elegir(quieren), { hace: 'abrir', con });
    } else if (con && !union && !impideAbrir(partida, yo, con)) {
      const n = abrirMesa(partida, nuevaId(partida), mia, con, A.pidioElOtro + 12);
      n.espera = sumarDias(partida.fecha, I.dias);
      n.proxima = n.espera;
      anotar(partida, yo, 'tratadoOferta', hecho(partida, con, { fecha: n.espera }), {
        aviso: true,
      });
    }
  }
  if (!azar.probabilidad(I.mes)) return;
  const vistas = new Set<string>([mia]);
  const grandes: { aduana: string; pesa: number }[] = [];
  for (const id of Object.keys(partida.paises)) {
    const aduana = aduanaDe(partida, id);
    if (vistas.has(aduana) || !decidePorSuCuenta(aduana)) continue;
    vistas.add(aduana);
    const pib = suma(
      paisesDeLaAduana(partida, aduana).map((x) => partida.paises[x]?.economia?.pib ?? 0),
    );
    if (pib > 0) grandes.push({ aduana, pesa: Math.sqrt(pib) });
  }
  let queda = azar.siguiente() * suma(grandes.map((x) => x.pesa));
  const quien = grandes.find((x) => (queda -= x.pesa) <= 0)?.aduana;
  if (!quien) return;
  const con = barajados(
    conQuienTratar(partida, cabezaDe(partida, quien), 6).filter((x) => x !== mia),
    azar,
  )[0];
  if (!con) return;
  enVigor(
    partida,
    quien,
    con,
    aMedias(loQueQuiere(partida, quien, con), loQueQuiere(partida, con, quien)),
  );
}
const barajados = (lista: readonly string[], azar: Azar): string[] =>
  lista.length ? [azar.elegir(lista)] : [];

export const sistemaTratados: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      if (partida.propuestas || partida.negociaciones) dia(partida, azar);
      continue;
    }
    if (ritmo !== 'mensual') continue;
    for (const [par, hasta] of Object.entries(partida.sinTrato ?? {})) {
      if (hasta > fecha) continue;
      const quedan = { ...partida.sinTrato };
      delete quedan[par];
      if (Object.keys(quedan).length) partida.sinTrato = quedan;
      else delete partida.sinTrato;
    }
    losDemas(partida, azar);
    for (const { de, a, nivel } of aQuienSancionarian(partida, azar)) {
      if (esMia(partida, de) && esUnionAduanera(de)) {
        const yo = yoSoy(partida);
        const otros = paisesDeLaAduana(partida, de).filter(
          (id) => id !== yo && conComercio(partida.paises[id]),
        );
        if (!yaSePropone(partida, de, a)) {
          proponer(partida, de, azar.elegir(otros), {
            hace: 'sancionar',
            con: a,
            nivel,
            motivo: 'represion',
          });
        }
        continue;
      }
      sancionar(partida, de, a, nivel, azar, 'represion');
      const mia = esMia(partida, a);
      anotar(
        partida,
        mia ? yoSoy(partida) : cabezaDe(partida, de),
        mia ? 'sancionRecibe' : 'sancionPuesta',
        datosDeLaSancion(
          partida,
          { de, a, nivel, motivo: 'represion' },
          mia ? a : cabezaDe(partida, de),
        ),
        { intensidad: 3, aviso: mia, importante: mia },
      );
    }
    mesDeSanciones(partida, azar);
  }
};
