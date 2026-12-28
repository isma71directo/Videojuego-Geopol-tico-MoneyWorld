/**
 * Lo que se decide sobre los aranceles (Fase 57, tarea f57-t2) y lo que hacen los demás países. En una unión aduanera los
 * aranceles son de todos: su país solo puede pedir un cambio, que se vota. A quien se le pone una barrera puede responder con la
 * suya o denunciarla ante la Organización Mundial del Comercio, que tarda meses en dar la razón a uno de los dos. Lo que hace
 * cada barrera está en aranceles.ts. Parámetros en config/aranceles.json. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import {
  arancelesDe,
  arancelesDe2010,
  arancelMedio,
  CUPOS,
  GRUPOS,
  LIMITE_ARANCEL,
  loQueCuestanLasPrimas,
  loQueRecaudan,
  loQueVendePorGrupos,
  medioCon,
  medir,
  mesDeAranceles,
  politicaDe,
  ponerArancel,
  PRIMAS,
  ramasDelGrupo,
  type Aduana,
  type ClaseMedida,
  type Grupo,
  type Medida,
  type Politica,
  type PorGrupo,
} from './aranceles';
import type { Azar } from './azar';
import { empujeDeBarreras } from './barreras';
import { conComercio, parteDe, vendiaEn2010, type ConComercio } from './comercio';
import config from './config/aranceles.json';
import type { HechoComercio } from './decidir-comercio';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { paroCiclico, pibNominal } from './economia';
import { loQueSubenLosPrecios, pesoDeLosImpuestos } from './efectos-impuestos';
import { sumarMeses } from './efectos';
import { conImpuesto } from './impuestos';
import { hayTratado } from './libre-comercio';
import type { Sistema } from './motor';
import { esMiembro } from './organizaciones';
import type { Partida } from './partida';
import { idDelLider, opinionDe, personajeDe } from './personajes';
import { apuntarEntreAduanas, opinionEntre } from './relaciones';
import { habitantesDe } from './presupuesto';
import { conRamas, FICHAS, RAMAS, sitioDeRama, valoresDeRamas, type Rama } from './ramas';
import {
  aduanaDe,
  decidePorSuCuenta,
  esUnionAduanera,
  paisesDeLaAduana,
  type UnionAduanera,
} from './tratados';

const { responde: P, omc: O, ia: I, voto: V, gustos: U, efectos: E } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
/** Lo que se vendía en 2010 está en millones de dólares. */
const MILLONES = 1e6;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);

/** Un cambio en lo que se paga por entrar: el arancel general de un grupo, el que se pone a un país (0: se quita) o una cuota (1: se quita). */
export type CambioArancel =
  | { general: Grupo; valor: number }
  | { contra: string; grupo: Grupo; valor: number }
  | { cupo: Grupo; parte: number };
export type AccionAranceles =
  | { cambia: CambioArancel }
  /** La ayuda a la exportación de un grupo (cada país la suya, también en una unión). */
  | { prima: Grupo; nivel: number }
  /** Denunciar una barrera de otro ante la OMC. */
  | { denuncia: string; medida: Medida }
  /** Ante un fallo en contra: quitar la barrera o mantenerla. */
  | { fallo: string; cumple: boolean }
  /** El voto en la unión. */
  | { vota: string; favor: boolean };

/** Una denuncia ante la OMC. */
export interface Queja {
  id: string;
  de: string;
  contra: string;
  medida: Medida;
  /** El día del fallo y, si se pierde, hasta cuándo se puede cumplir. */
  fecha: string;
  hasta?: string;
}
/** Un cambio que se vota en una unión. */
export interface Votacion {
  id: string;
  union: UnionAduanera;
  pide: string;
  cambio: CambioArancel;
  fecha: string;
  /** Lo que votará el país del jugador (sin decidir, no cuenta a favor). */
  voto?: boolean;
}
/** Lo que va a hacer otro país. */
export interface Respuesta {
  de: string;
  a: string;
  medida: Medida;
  fecha: string;
  como: 'arancel' | 'omc';
  /** Lo que pierde de lo que vende fuera. */
  dano: number;
}

// ── Ayudas ──

export const yoSoy = (partida: Partida): string => partida.jugador.paisId;
/** ¿Es la aduana del país del jugador? */
export const esMia = (partida: Partida, aduana: string): boolean =>
  aduana === yoSoy(partida) || aduanaDe(partida, yoSoy(partida)) === aduana;
const aduanaDeLa = (partida: Partida, id: string): Aduana => ((partida.aduanas ??= {})[id] ??= {});
/** El país que más pesa de una aduana (para hablar con él y para saber qué piensa). */
export function cabezaDe(partida: Partida, aduana: string): string {
  const suyos = paisesDeLaAduana(partida, aduana).filter((id) => partida.paises[id]?.economia);
  return suyos.reduce(
    (a, b) => (partida.paises[b]!.economia!.pib > partida.paises[a]!.economia!.pib ? b : a),
    suyos[0] ?? aduana,
  );
}
/** Quita lo que ya no dice nada. */
function limpiar(partida: Partida, id: string): void {
  const a = partida.aduanas?.[id];
  if (!a) return;
  for (const [quien, suyos] of Object.entries(a.contra ?? {})) {
    if (!Object.keys(suyos).length) delete a.contra![quien];
  }
  if (a.contra && !Object.keys(a.contra).length) delete a.contra;
  if (a.cupos && !Object.keys(a.cupos).length) delete a.cupos;
  if (a.nuevas && !a.nuevas.length) delete a.nuevas;
  if (!Object.keys(a).length) delete partida.aduanas![id];
  if (!Object.keys(partida.aduanas!).length) delete partida.aduanas;
}
export function anotar(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  comercio: HechoComercio,
  { coste = 0, intensidad = 2, aviso = false, importante = false, popularidad = 0 } = {},
): Acontecimiento {
  const hecho = anotarDecision(partida, pais, tipo, {
    fecha: partida.fecha,
    coste,
    intensidad,
    ...(popularidad ? { popularidad } : {}),
    comercio,
  });
  if (aviso && pais === yoSoy(partida)) avisar(partida, hecho, importante);
  return hecho;
}
const recordar = (
  partida: Partida,
  de: string,
  a: string,
  tipo: keyof typeof config.recuerdos,
  parte = 1,
): void => {
  const { puntos, meses } = config.recuerdos[tipo];
  apuntarEntreAduanas(partida, de, a, { tipo, puntos: puntos * parte, meses });
};

/** Lo que hay puesto ahora de lo que toca un cambio (el arancel, los puntos de más o la parte que entra). */
export function valorDeAhora(partida: Partida, aduana: string, cambio: CambioArancel): number {
  const a = partida.aduanas?.[aduana];
  if ('cupo' in cambio) return a?.cupos?.[cambio.cupo] ?? 1;
  if ('contra' in cambio) return a?.contra?.[cambio.contra]?.[cambio.grupo]?.valor ?? 0;
  const estado = partida.paises[cabezaDe(partida, aduana)];
  return estado ? arancelesDe(estado)[cambio.general] : 0;
}
export const grupoDelCambio = (c: CambioArancel): Grupo =>
  'cupo' in c ? c.cupo : 'contra' in c ? c.grupo : c.general;
const valorDe = (c: CambioArancel): number => ('cupo' in c ? c.parte : c.valor);
/** ¿Pone más barrera que ahora? */
const sube = (partida: Partida, aduana: string, c: CambioArancel): boolean =>
  'cupo' in c
    ? c.parte < valorDeAhora(partida, aduana, c)
    : c.valor > valorDeAhora(partida, aduana, c);
const medidaDe = (c: CambioArancel): Medida =>
  'cupo' in c
    ? { clase: 'cupo', grupo: c.cupo }
    : 'contra' in c
      ? { clase: 'contra', grupo: c.grupo, contra: c.contra }
      : { clase: 'general', grupo: c.general };
const mismaMedida = (a: Medida, b: Medida): boolean =>
  a.clase === b.clase && a.grupo === b.grupo && a.contra === b.contra;

/** El cambio, con sus valores dentro de los límites; null, si no es válido. */
function enRegla(partida: Partida, aduana: string, c: CambioArancel): CambioArancel | null {
  if (!GRUPOS.includes(grupoDelCambio(c)) || !Number.isFinite(valorDe(c))) return null;
  if ('cupo' in c) return CUPOS.includes(c.parte) ? c : null;
  const valor = Math.round(10 * entre(c.valor, 0, LIMITE_ARANCEL)) / 10;
  if ('general' in c) return { general: c.general, valor };
  if (c.contra === aduana || aduanaDe(partida, c.contra) === aduana) return null;
  // (A un país de una unión se le pone a toda la unión: es quien vende.)
  const contra = aduanaDe(partida, c.contra);
  if (!esUnionAduanera(contra) && !conComercio(partida.paises[contra])) return null;
  return { contra, grupo: c.grupo, valor };
}
/** Pone un cambio en una aduana. */
function poner(partida: Partida, aduana: string, c: CambioArancel, responde = false): void {
  if ('general' in c) {
    const cambia = c.valor - valorDeAhora(partida, aduana, c);
    for (const id of paisesDeLaAduana(partida, aduana)) {
      const estado = partida.paises[id];
      if (conComercio(estado)) {
        ponerArancel(estado, c.general, arancelesDe(estado)[c.general] + cambia);
      }
    }
    return;
  }
  const a = aduanaDeLa(partida, aduana);
  if ('cupo' in c) {
    if (c.parte < 1) (a.cupos ??= {})[c.cupo] = c.parte;
    else delete a.cupos?.[c.cupo];
  } else {
    const suyos = ((a.contra ??= {})[c.contra] ??= {});
    if (c.valor > 0) {
      suyos[c.grupo] = {
        valor: c.valor,
        desde: partida.fecha,
        ...(responde ? { responde: true as const } : {}),
      };
    } else delete suyos[c.grupo];
  }
  limpiar(partida, aduana);
}
/** Lo que cuenta la noticia de un cambio. */
const datosDelCambio = (partida: Partida, aduana: string, c: CambioArancel): HechoComercio => ({
  grupo: grupoDelCambio(c),
  antes: Math.round(100 * valorDeAhora(partida, aduana, c)) / 100,
  ahora: valorDe(c),
  medida: medidaDe(c).clase,
  ...('contra' in c ? { con: c.contra } : {}),
  ...(esUnionAduanera(aduana) ? { union: aduana } : {}),
});
/** Los demás lo mirarán a primeros de mes. */
function paraMirar(partida: Partida, aduana: string, medida: Medida): void {
  const a = aduanaDeLa(partida, aduana);
  a.nuevas = [...(a.nuevas ?? []).filter((m) => !mismaMedida(m, medida)), medida];
}

// ── Lo que se espera ──

export type NoArancel = 'igual' | 'vota' | 'descanso' | 'sinDatos';
export interface Danado {
  aduana: string;
  /** Lo que deja de vender al año (dólares corrientes) y la parte de todo lo que vende fuera. */
  ventas: number;
  dano: number;
  /** La probabilidad de que responda. */
  responde: number;
}
export interface PrevisionArancel {
  no: NoArancel | null;
  /** Desde cuándo se podrá, si hay que esperar. */
  desde?: string;
  /** El arancel medio, y lo que se recauda de más o de menos al año (dólares corrientes). */
  medio: { antes: number; ahora: number };
  recauda: number;
  /** Lo que suben los precios, lo que se compra de menos fuera y lo que se producirá de menos con los años (tanto por uno). */
  precios: number;
  compras: number;
  produccion: number;
  /** Lo que gana o pierde cada sector (tanto por uno), los que más cambian. */
  sectores: { rama: Rama; cambio: number }[];
  danados: Danado[];
  /** Si se vota en una unión: los que estarían a favor, su población y la probabilidad de que salga. */
  voto: PrevisionVoto | null;
}
export interface PrevisionVoto {
  union: UnionAduanera;
  aFavor: number;
  paises: number;
  poblacion: number;
  probable: number;
  fecha: string;
}
/** La política de un país con un cambio puesto. */
function politicaCon(p: Politica, c: CambioArancel, cambia: number): Politica {
  if ('general' in c) {
    const ahora = entre(p.generales[c.general] + cambia, 0, LIMITE_ARANCEL);
    return { ...p, generales: { ...p.generales, [c.general]: ahora } };
  }
  if ('cupo' in c) return { ...p, cupos: { ...p.cupos, [c.cupo]: c.parte } };
  const contra = { ...p.contra, [c.contra]: { ...p.contra[c.contra], [c.grupo]: c.valor } };
  return { ...p, contra };
}
/** Lo que un país (o una unión) piensa de otro, de 0 a 100; del Gobierno del jugador, lo que piensa su líder. */
export function opinionDeLa(partida: Partida, aduana: string, de: string): number {
  const quien = cabezaDe(partida, aduana);
  if (!esMia(partida, de)) return opinionEntre(partida, quien, cabezaDe(partida, de));
  const lider = personajeDe(partida, idDelLider(quien));
  return lider ? opinionDe(partida, lider) : 50;
}
/** La probabilidad de que un país responda a una barrera que le hace perder esa parte de lo que vende fuera. */
export function probabilidadDeResponder(
  partida: Partida,
  quien: string,
  a: string,
  dano: number,
): number {
  if (dano < P.desde) return 0;
  // Quien depende mucho del otro se lo piensa; si los dos ya se han puesto barreras, también.
  const suyos = paisesDeLaAduana(partida, quien);
  const vende = suma(suyos.map(vendiaEn2010));
  const depende =
    suma(
      suyos.map((de) =>
        suma(paisesDeLaAduana(partida, a).map((x) => (vendiaEn2010(de) * parteDe(de, x)) / 100)),
      ),
    ) / Math.max(1, vende);
  const ya = partida.aduanas?.[quien]?.contra?.[a] ? 0.35 : 1;
  const p =
    P.base +
    P.porDano * dano +
    P.opinion * (50 - opinionDeLa(partida, quien, a)) +
    (hayTratado(partida, quien, a) ? P.tratado : 0) -
    P.teme * Math.max(0, depende - 0.2);
  return ya * entre(p, 0.03, P.maximo);
}
/** Lo que pierde cada país o unión con unos frenos en los países de una aduana. */
function danosDe(
  partida: Partida,
  aduana: string,
  frenos: (pais: string) => Readonly<Record<string, number>>,
): Danado[] {
  const pierde = new Map<string, number>();
  for (const pais of paisesDeLaAduana(partida, aduana)) {
    for (const [de, n] of Object.entries(frenos(pais))) {
      if (n >= 0) continue;
      const suyo = aduanaDe(partida, de);
      const menos = (vendiaEn2010(de) * parteDe(de, pais) * (1 - Math.exp(n))) / 100;
      pierde.set(suyo, (pierde.get(suyo) ?? 0) + menos);
    }
  }
  return [...pierde]
    .filter(([quien]) => quien !== aduana)
    .map(([quien, menos]) => {
      const dano = menos / Math.max(1, suma(paisesDeLaAduana(partida, quien).map(vendiaEn2010)));
      const cabeza = partida.paises[cabezaDe(partida, quien)]?.economia;
      const hoy = cabeza ? pibNominal(cabeza) / Math.max(1, cabeza.pib) : 1;
      return {
        aduana: quien,
        ventas: MILLONES * menos * hoy,
        dano,
        responde: decidePorSuCuenta(quien)
          ? probabilidadDeResponder(partida, quien, aduana, dano)
          : 0,
      };
    })
    .sort((a, b) => b.ventas - a.ventas);
}
/** Lo que cambia cada sector de un país entre dos situaciones (tanto por uno). */
export function sectoresEntre(
  antes: Parameters<typeof empujeDeBarreras>[2],
  ahora: Parameters<typeof empujeDeBarreras>[2],
): { rama: Rama; cambio: number }[] {
  return RAMAS.map((rama) => ({
    rama,
    cambio:
      Math.exp(
        empujeDeBarreras(rama, FICHAS[rama], ahora) - empujeDeBarreras(rama, FICHAS[rama], antes),
      ) - 1,
  }))
    .filter(({ cambio }) => Math.abs(cambio) >= 0.001)
    .sort((a, b) => b.cambio - a.cambio);
}
/** Lo que se espera de un cambio antes de decidirlo. */
export function preverArancel(
  partida: Partida,
  pais: string,
  pide: CambioArancel,
): PrevisionArancel {
  const nada: PrevisionArancel = {
    no: 'sinDatos',
    medio: { antes: 0, ahora: 0 },
    recauda: 0,
    precios: 0,
    compras: 0,
    produccion: 0,
    sectores: [],
    danados: [],
    voto: null,
  };
  const estado = partida.paises[pais];
  const aduana = aduanaDe(partida, pais);
  const c = enRegla(partida, aduana, pide);
  if (!c || !conComercio(estado) || !estado.presupuesto?.impuestos) return nada;
  const { economia, comercio: x, presupuesto } = estado;
  const vende = loQueVendePorGrupos(partida);
  const cambia = valorDe(c) - valorDeAhora(partida, aduana, c);
  const mide = (id: string, con: boolean) => {
    const suyo = partida.paises[id];
    if (!conComercio(suyo)) return null;
    const p = politicaDe(partida, id, suyo);
    return medir(id, suyo, con ? politicaCon(p, c, cambia) : p, vende);
  };
  const [antes, ahora] = [mide(pais, false)!, mide(pais, true)!];
  const medio = {
    antes: arancelMedio(estado),
    ahora: 'general' in c ? medioCon(estado, c.general, c.valor) : arancelMedio(estado),
  };
  const con = conImpuesto(presupuesto.impuestos, 'aranceles', medio.ahora);
  const peso =
    pesoDeLosImpuestos({
      ...presupuesto.impuestos,
      ...con,
      activos: { ...presupuesto.impuestos.activos, aranceles: medio.ahora > 0 },
    }).precios - pesoDeLosImpuestos(presupuesto.impuestos).precios;
  const { importaciones } = economia.demandaBase;
  const compra = pibNominal(economia) * economia.demanda.importaciones;
  const voto = esUnionAduanera(aduana) ? preverVoto(partida, aduana, c, pais) : null;
  const pendiente = partida.votaciones?.find((v) => v.union === aduana);
  const espera = esUnionAduanera(aduana) ? partida.aduanas?.[aduana]?.vuelve : undefined;
  return {
    no: !cambia
      ? 'igual'
      : pendiente
        ? 'vota'
        : espera && espera > partida.fecha
          ? 'descanso'
          : null,
    ...(espera ? { desde: espera } : {}),
    medio,
    recauda:
      loQueRecaudan(estado, medio.ahora) -
      loQueRecaudan(estado) +
      (ahora.recauda - antes.recauda) * compra,
    precios:
      loQueSubenLosPrecios(peso, economia) +
      (E.precios * (ahora.extra - antes.extra) * importaciones) / (1 + importaciones),
    compras: Math.exp(-E.total * (ahora.total - antes.total)) - 1,
    produccion:
      Math.exp(-E.lastre * (ahora.total - antes.total) * Math.min(0.8, importaciones)) - 1,
    sectores: sectoresEntre({ ...x, barreras: antes.barreras }, { ...x, barreras: ahora.barreras }),
    danados: danosDe(partida, aduana, (id) => {
      const [a, b] = [mide(id, false), mide(id, true)];
      return Object.fromEntries(
        Object.entries(b?.frenos ?? {}).map(([de, n]) => [de, n - Math.min(0, a?.frenos[de] ?? 0)]),
      );
    }).filter(({ dano }) => dano > 2e-5),
    voto,
  };
}
export interface PrevisionPrima {
  no: NoArancel | null;
  /** Lo que cuesta al año (dólares corrientes) y lo que gana cada sector (tanto por uno). */
  coste: number;
  sectores: { rama: Rama; cambio: number }[];
}
export function preverPrima(
  partida: Partida,
  pais: string,
  grupo: Grupo,
  nivel: number,
): PrevisionPrima {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || PRIMAS[nivel] === undefined) {
    return { no: 'sinDatos', coste: 0, sectores: [] };
  }
  const { comercio: x, economia } = estado;
  const vende = loQueVendePorGrupos(partida)(pais);
  const primas = { ...x.primas, [grupo]: nivel };
  return {
    no: nivel === (x.primas?.[grupo] ?? 0) ? 'igual' : null,
    coste:
      loQueCuestanLasPrimas(estado, { [grupo]: nivel }, vende) *
      (pibNominal(economia) / Math.max(1, economia.pib)),
    sectores: sectoresEntre(x, { ...x, primas }),
  };
}

// ── Votar en una unión ──

/** Lo que pesa un grupo en lo que produce un país. */
const pesaElGrupo = (partida: Partida, pais: string, grupo: Grupo): number => {
  const estado = partida.paises[pais];
  if (!conRamas(estado)) return 0;
  const valores = valoresDeRamas(pais, estado);
  return (
    suma(ramasDelGrupo(grupo).map((r) => valores[sitioDeRama(r)]!)) /
    Math.max(1, estado.economia.pib)
  );
};
/** Los puntos de arancel que cambia algo (una cuota, los que haría falta para lo mismo). */
const puntosDe = (partida: Partida, aduana: string, c: CambioArancel): number =>
  (valorDe(c) - valorDeAhora(partida, aduana, c)) * ('cupo' in c ? -60 : 1);
/** Lo que le gusta un cambio a un país (por encima de 0, a favor). */
export function gusta(
  partida: Partida,
  pais: string,
  union: UnionAduanera,
  c: CambioArancel,
): number {
  const estado = partida.paises[pais];
  if (!estado?.economia) return -1;
  const grupo = grupoDelCambio(c);
  const todos = paisesDeLaAduana(partida, union).filter((id) => partida.paises[id]?.economia);
  const media = suma(todos.map((id) => pesaElGrupo(partida, id, grupo))) / todos.length;
  const suyo = pesaElGrupo(partida, pais, grupo) / Math.max(1e-4, media) - 1;
  const vende =
    'contra' in c
      ? suma(paisesDeLaAduana(partida, c.contra).map((a) => parteDe(pais, a))) / 100
      : 0;
  const protege =
    U.sector * entre(suyo, -0.6, 0.8) +
    U.paro * 100 * entre(paroCiclico(estado.economia), -0.04, 0.12) +
    U.protege -
    U.cuanto * Math.abs(puntosDe(partida, union, c)) -
    U.vende * vende;
  return sube(partida, union, c) ? protege : -protege;
}
function gentesDe(partida: Partida, pais: string): number {
  const { presupuesto, economia, demografia } = partida.paises[pais]!;
  return presupuesto && economia ? habitantesDe({ presupuesto, economia, demografia }) : 0;
}
const sale = (paises: number, poblacion: number): boolean =>
  paises >= V.paises && poblacion >= V.poblacion;
/** Cómo iría una votación si se pidiera hoy, por lo que le gusta a cada país (por encima de 0, a favor). */
export function preverUnion(
  partida: Partida,
  union: UnionAduanera,
  gusta: (pais: string) => number,
  pide: string,
  ruido = U.azar,
): PrevisionVoto {
  const todos = paisesDeLaAduana(partida, union).filter((id) => partida.paises[id]?.economia);
  const gente = todos.map((id) => gentesDe(partida, id));
  // (La probabilidad de que cada uno vote a favor; el que lo pide, seguro.)
  const favor = todos.map((id) =>
    id === pide ? 1 : 1 / (1 + Math.exp((-1.7 * gusta(id)) / ruido)),
  );
  const todo = Math.max(1, suma(gente));
  const aFavor = suma(favor);
  const poblacion = suma(favor.map((p, i) => p * gente[i]!)) / todo;
  // Lo que se puede desviar cada cuenta, sobre lo que hace falta.
  const [d1, d2] = [
    Math.sqrt(suma(favor.map((p) => p * (1 - p)))) / todos.length,
    Math.sqrt(suma(favor.map((p, i) => p * (1 - p) * (gente[i]! / todo) ** 2))),
  ];
  const llega = (n: number, hace: number, d: number): number =>
    1 / (1 + Math.exp((-1.7 * (n - hace)) / Math.max(0.01, d)));
  return {
    union,
    aFavor: Math.round(aFavor),
    paises: todos.length,
    poblacion,
    probable: Math.min(
      llega(aFavor / todos.length, V.paises, d1),
      llega(poblacion, V.poblacion, d2),
    ),
    fecha: sumarMeses(partida.fecha, V.meses),
  };
}
export const preverVoto = (
  partida: Partida,
  union: UnionAduanera,
  c: CambioArancel,
  pide: string,
): PrevisionVoto => preverUnion(partida, union, (id) => gusta(partida, id, union, c), pide);
/** Se cuentan los votos de una unión: cuántos a favor, de cuántos, qué parte de la población y si sale. */
export function contarUnion(
  partida: Partida,
  { union, pide, voto }: Pick<Votacion, 'union' | 'pide' | 'voto'>,
  gusta: (pais: string) => number,
  azar: Azar,
  ruido = U.azar,
): { votos: [favor: number, todos: number]; parte: number; gana: boolean } {
  const yo = yoSoy(partida);
  const todos = paisesDeLaAduana(partida, union).filter((id) => partida.paises[id]?.economia);
  const gente = todos.map((id) => gentesDe(partida, id));
  const votos = todos.map((id) =>
    id === yo ? (voto ?? pide === yo) : id === pide || gusta(id) + ruido * azar.normal() > 0,
  );
  const favor = votos.filter(Boolean).length;
  const parte = suma(gente.filter((_, i) => votos[i])) / Math.max(1, suma(gente));
  return {
    votos: [favor, todos.length],
    parte: Math.round(1000 * parte) / 1000,
    gana: sale(favor / todos.length, parte),
  };
}
function votar(partida: Partida, v: Votacion, azar: Azar): void {
  const yo = yoSoy(partida);
  const cuenta = contarUnion(partida, v, (id) => gusta(partida, id, v.union, v.cambio), azar);
  const { gana } = cuenta;
  const datos = datosDelCambio(partida, v.union, v.cambio);
  if (gana) {
    const masBarrera = sube(partida, v.union, v.cambio);
    poner(partida, v.union, v.cambio);
    if (masBarrera) paraMirar(partida, v.union, medidaDe(v.cambio));
  }
  if (!esMia(partida, v.union)) return;
  aduanaDeLa(partida, v.union).vuelve = sumarMeses(partida.fecha, V.descanso);
  anotar(
    partida,
    yo,
    'unionVota',
    {
      ...datos,
      union: v.union,
      ...cuenta,
    },
    { intensidad: 3, aviso: true, importante: v.pide === yo },
  );
}

// ── Decidir ──

export const nuevaId = (partida: Partida): string =>
  `a${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`;
/** Los que han puesto una barrera al país del jugador, y la suya contra ellos: se puede denunciar. */
export function sePuedeDenunciar(partida: Partida, pais: string, otra: string, m: Medida): boolean {
  const mia = aduanaDe(partida, pais);
  return (
    otra !== mia &&
    esMiembro(partida, 'omc', pais) &&
    esMiembro(partida, 'omc', cabezaDe(partida, otra)) &&
    !partida.quejas?.some((q) => q.de === mia && q.contra === otra && mismaMedida(q.medida, m)) &&
    sigue(partida, otra, m) &&
    (m.clase !== 'contra' || m.contra === mia)
  );
}
/** ¿Sigue puesta una barrera? */
function sigue(partida: Partida, aduana: string, m: Medida): boolean {
  const a = partida.aduanas?.[aduana];
  if (m.clase === 'contra') return (a?.contra?.[m.contra!]?.[m.grupo]?.valor ?? 0) > 0;
  if (m.clase === 'cupo') return (a?.cupos?.[m.grupo] ?? 1) < 1;
  const cabeza = cabezaDe(partida, aduana);
  const estado = partida.paises[cabeza];
  if (!estado) return false;
  if (m.clase === 'prima') return (estado.comercio?.primas?.[m.grupo] ?? 0) > 0;
  return arancelesDe(estado)[m.grupo] - arancelesDe2010(cabeza, estado)[m.grupo] >= O.general;
}
/** Quita una barrera (la que se ha perdido en la OMC, o la que ya no hace falta). */
function quitar(partida: Partida, aduana: string, m: Medida): void {
  const cabeza = partida.paises[cabezaDe(partida, aduana)];
  if (m.clase === 'contra') poner(partida, aduana, { contra: m.contra!, grupo: m.grupo, valor: 0 });
  else if (m.clase === 'cupo') poner(partida, aduana, { cupo: m.grupo, parte: 1 });
  else if (m.clase === 'general' && cabeza) {
    const antes = arancelesDe2010(cabezaDe(partida, aduana), cabeza)[m.grupo];
    poner(partida, aduana, { general: m.grupo, valor: antes });
  } else if (cabeza?.comercio) ponerPrima(cabeza as ConComercio, m.grupo, 0);
}
/** Quita todos los aranceles especiales de una aduana contra otra. */
export function quitarBarreras(partida: Partida, de: string, contra: string): void {
  const a = partida.aduanas?.[de];
  if (a?.contra) delete a.contra[contra];
  limpiar(partida, de);
}
function ponerPrima({ comercio: x }: ConComercio, grupo: Grupo, nivel: number): void {
  if (nivel) (x.primas ??= {})[grupo] = nivel;
  else delete x.primas?.[grupo];
  if (x.primas && !Object.keys(x.primas).length) delete x.primas;
}
function denunciar(partida: Partida, de: string, contra: string, medida: Medida, azar: number) {
  const meses = Math.round(O.meses[0]! + azar * (O.meses[1]! - O.meses[0]!));
  const queja: Queja = {
    id: nuevaId(partida),
    de,
    contra,
    medida,
    fecha: sumarMeses(partida.fecha, meses),
  };
  partida.quejas = [...(partida.quejas ?? []), queja];
  return queja;
}
const cerrarQueja = (partida: Partida, q: Queja): void => {
  partida.quejas = (partida.quejas ?? []).filter((x) => x !== q);
  if (!partida.quejas.length) delete partida.quejas;
};

export function decidirAranceles(
  partida: Partida,
  pais: string,
  accion: AccionAranceles,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !estado.presupuesto) return null;
  const aduana = aduanaDe(partida, pais);
  if ('cambia' in accion) {
    const c = enRegla(partida, aduana, accion.cambia);
    if (!c || preverArancel(partida, pais, c).no) return null;
    const datos = datosDelCambio(partida, aduana, c);
    if (esUnionAduanera(aduana)) {
      const fecha = sumarMeses(partida.fecha, V.meses);
      const v: Votacion = { id: nuevaId(partida), union: aduana, pide: pais, cambio: c, fecha };
      if (pais === yoSoy(partida)) v.voto = true;
      partida.votaciones = [...(partida.votaciones ?? []), v];
      return anotar(partida, pais, 'unionPide', { ...datos, fecha });
    }
    const masBarrera = sube(partida, aduana, c);
    poner(partida, aduana, c);
    if (masBarrera) {
      paraMirar(partida, aduana, medidaDe(c));
      if ('contra' in c) recordar(partida, aduana, c.contra, 'arancel');
    } else if ('contra' in c && c.valor === 0) {
      recordar(partida, aduana, c.contra, 'arancelFuera');
    }
    return anotar(partida, pais, 'arancelCambia', datos, { intensidad: 3 });
  }
  if ('prima' in accion) {
    const { prima, nivel } = accion;
    if (!GRUPOS.includes(prima) || preverPrima(partida, pais, prima, nivel).no) return null;
    const antes = estado.comercio.primas?.[prima] ?? 0;
    const coste = preverPrima(partida, pais, prima, nivel).coste;
    ponerPrima(estado, prima, nivel);
    if (nivel > antes) paraMirar(partida, pais, { clase: 'prima', grupo: prima });
    return anotar(partida, pais, 'primaExportar', {
      grupo: prima,
      antes: PRIMAS[antes]!,
      ahora: PRIMAS[nivel]!,
      ventas: coste,
    });
  }
  if ('denuncia' in accion) {
    const { denuncia: otra, medida } = accion;
    if (!GRUPOS.includes(medida.grupo) || !sePuedeDenunciar(partida, pais, otra, medida))
      return null;
    const m: Medida = {
      clase: medida.clase,
      grupo: medida.grupo,
      ...(medida.contra ? { contra: medida.contra } : {}),
    };
    const q = denunciar(partida, aduana, otra, m, 0.5);
    return anotar(partida, pais, 'omcDenuncia', {
      con: otra,
      grupo: m.grupo,
      medida: m.clase,
      fecha: q.fecha,
      denuncia: aduana,
    });
  }
  if ('vota' in accion) {
    const v = partida.votaciones?.find((x) => x.id === accion.vota && x.union === aduana);
    if (!v || v.pide === pais || typeof accion.favor !== 'boolean') return null;
    v.voto = accion.favor;
    return anotar(partida, pais, 'unionVoto', {
      ...datosDelCambio(partida, aduana, v.cambio),
      union: v.union,
      gana: accion.favor,
      fecha: v.fecha,
    });
  }
  const q = partida.quejas?.find((x) => x.id === accion.fallo && x.hasta);
  if (!q || typeof accion.cumple !== 'boolean') return null;
  if (q.contra !== pais && (q.contra !== aduana || esUnionAduanera(aduana))) return null;
  return cumplir(partida, q, accion.cumple);
}
/** Quien ha perdido en la OMC quita la barrera, o la mantiene y el otro le puede castigar. */
function cumplir(partida: Partida, q: Queja, cumple: boolean): Acontecimiento | null {
  cerrarQueja(partida, q);
  const [mia, suya] = [esMia(partida, q.contra), esMia(partida, q.de)];
  if (cumple) {
    quitar(partida, q.contra, q.medida);
    recordar(partida, q.contra, q.de, 'arancelFuera');
  } else {
    recordar(partida, q.contra, q.de, 'omcIncumple');
    if (suya) {
      // (El jugador puede poner su arancel sin que le respondan.)
      const a = aduanaDeLa(partida, q.de);
      a.permiso = { ...a.permiso, [q.contra]: sumarMeses(partida.fecha, 24) };
    } else {
      const castigo = castigar(partida, q.de, q.contra, q.medida, { veces: O.castigo });
      if (mia) return castigo;
    }
  }
  if (!mia && !suya) return null;
  return anotar(
    partida,
    yoSoy(partida),
    'omcCumple',
    {
      con: mia ? q.de : q.contra,
      grupo: q.medida.grupo,
      medida: q.medida.clase,
      gana: cumple,
      denuncia: q.de,
    },
    { intensidad: 3, aviso: !mia, importante: false },
  );
}

// ── Lo que responden los demás ──

/** El grupo con el que más daño se hace a un país: lo que más vende allí. */
function dondeDuele(partida: Partida, quien: string, a: string): Grupo {
  const vende = loQueVendePorGrupos(partida);
  const ya = partida.aduanas?.[quien]?.contra?.[a] ?? {};
  const suyos = paisesDeLaAduana(partida, a);
  const cuanto = (g: Grupo): number =>
    suma(
      suyos.map(
        (de) =>
          vendiaEn2010(de) *
          vende(de)[g] *
          suma(paisesDeLaAduana(partida, quien).map((x) => parteDe(de, x))),
      ),
    ) *
    (P.duele[g] / (ya[g] ? 4 : 1));
  return GRUPOS.reduce((x, y) => (cuanto(y) > cuanto(x) ? y : x));
}
/** Pone un arancel especial como respuesta. */
export function castigar(
  partida: Partida,
  quien: string,
  a: string,
  medida: Medida,
  /** Cuántas veces lo que le han puesto (o un valor fijo) y lo que pierde quien responde, para saber cuándo quitarlo. */
  { veces = 1, valor: fijo, dano }: { veces?: number; valor?: number; dano?: number } = {},
): Acontecimiento | null {
  const cabeza = cabezaDe(partida, a);
  const estado = partida.paises[cabeza];
  if (!estado) return null;
  const [min, max] = P.tipos as [number, number];
  const barrera =
    medida.clase === 'contra'
      ? (partida.aduanas?.[a]?.contra?.[quien]?.[medida.grupo]?.valor ?? min)
      : medida.clase === 'cupo'
        ? 60 * (1 - (partida.aduanas?.[a]?.cupos?.[medida.grupo] ?? 1))
        : medida.clase === 'prima'
          ? 100 * (PRIMAS[estado.comercio?.primas?.[medida.grupo] ?? 0] ?? 0)
          : arancelesDe(estado)[medida.grupo] - arancelesDe2010(cabeza, estado)[medida.grupo];
  // (A una ayuda a la exportación se responde en lo mismo que se ayuda.)
  const grupo = medida.clase === 'prima' ? medida.grupo : dondeDuele(partida, quien, a);
  const valor = fijo ?? entre(Math.round((veces * barrera) / 5) * 5, min, max);
  poner(partida, quien, { contra: a, grupo, valor }, true);
  // (A quien responde se le entiende mejor que a quien empieza.)
  recordar(partida, quien, a, 'arancel', 0.4);
  const puesto = partida.aduanas?.[quien]?.contra?.[a]?.[grupo];
  if (puesto) {
    puesto.por = medida;
    if (dano !== undefined) puesto.dano = Math.round(1e5 * dano) / 1e5;
  }
  if (!esMia(partida, a)) return null;
  return anotar(
    partida,
    yoSoy(partida),
    'arancelRecibe',
    {
      con: quien,
      grupo,
      ahora: valor,
      medida: 'contra',
      ...(esUnionAduanera(a) ? { union: a } : {}),
    },
    { intensidad: 3, aviso: true, importante: true },
  );
}
/** A primeros de mes, cada país mira las barreras nuevas y decide si responde. */
function mirarLoNuevo(partida: Partida, azar: Azar): void {
  for (const [aduana, a] of Object.entries(partida.aduanas ?? {})) {
    const { nuevas } = a;
    if (!nuevas) continue;
    delete a.nuevas;
    for (const medida of nuevas) {
      const danados =
        medida.clase === 'prima'
          ? danosDeUnaPrima(partida, aduana, medida.grupo)
          : danosDe(partida, aduana, (id) => frenosEn(partida, id));
      for (const { aduana: quien, dano, responde } of danados.slice(0, 12)) {
        if (medida.clase === 'contra' && quien !== medida.contra) continue;
        // (El jugador decide lo suyo; y quien tiene permiso de la OMC no recibe respuesta.)
        if (esMia(partida, quien) && !esUnionAduanera(quien)) continue;
        if (!decidePorSuCuenta(quien)) continue;
        if (a.permiso?.[quien] && a.permiso[quien] > partida.fecha) continue;
        const yaVa = partida.responden?.some((r) => r.de === quien && r.a === aduana);
        if (yaVa || !azar.probabilidad(responde)) continue;
        const enOmc =
          esMiembro(partida, 'omc', cabezaDe(partida, quien)) &&
          esMiembro(partida, 'omc', cabezaDe(partida, aduana));
        const como = enOmc && azar.probabilidad(P.omc) ? 'omc' : 'arancel';
        const fecha = sumarMeses(partida.fecha, azar.entero(P.meses[0]!, P.meses[1]!));
        (partida.responden ??= []).push({ de: quien, a: aduana, medida, fecha, como, dano });
      }
    }
    limpiar(partida, aduana);
  }
}
/** Lo que venden de menos los demás en un país por sus barreras (logaritmo). */
function frenosEn(partida: Partida, pais: string): Record<string, number> {
  const suyos: Record<string, number> = {};
  for (const [de, { comercio }] of Object.entries(partida.paises)) {
    const n = comercio?.frenos?.[pais];
    if (n) suyos[de] = n;
  }
  return suyos;
}
/** Los que pierden ventas porque otro ayuda a lo que vende fuera: los que venden lo mismo. */
function danosDeUnaPrima(partida: Partida, pais: string, grupo: Grupo): Danado[] {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return [];
  const vende = loQueVendePorGrupos(partida);
  const prima = PRIMAS[estado.comercio.primas?.[grupo] ?? 0] ?? 0;
  const mia = vendiaEn2010(pais) * vende(pais)[grupo];
  const todos = Object.keys(partida.paises).map((id) => ({
    aduana: aduanaDe(partida, id),
    suya:
      aduanaDe(partida, id) === aduanaDe(partida, pais) ? 0 : vendiaEn2010(id) * vende(id)[grupo],
    todo: vendiaEn2010(id),
  }));
  const mundo = suma(todos.map((x) => x.suya)) + mia;
  const por = new Map<string, { suya: number; todo: number }>();
  for (const { aduana, suya, todo } of todos) {
    const x = por.get(aduana) ?? { suya: 0, todo: 0 };
    por.set(aduana, { suya: x.suya + suya, todo: x.todo + todo });
  }
  return [...por]
    .map(([aduana, x]) => {
      const pierde = (E.prima * prima * mia * x.suya) / Math.max(1, mundo);
      const dano = (4 * pierde) / Math.max(1, x.todo);
      return {
        aduana,
        ventas: MILLONES * pierde,
        dano,
        responde: decidePorSuCuenta(aduana)
          ? probabilidadDeResponder(partida, aduana, aduanaDe(partida, pais), dano)
          : 0,
      };
    })
    .filter(({ aduana, dano }) => aduana !== aduanaDe(partida, pais) && dano > 0)
    .sort((a, b) => b.ventas - a.ventas);
}
/** Lo que pierde ahora un país o una unión por las barreras de otro. */
const danoDeAhora = (partida: Partida, quien: string, por: string): number =>
  danosDe(partida, por, (id) => frenosEn(partida, id)).find((x) => x.aduana === quien)?.dano ?? 0;

/** Los que respondieron quitan su arancel si ya no hay motivo, o si se cansan. */
function retirar(partida: Partida, azar: Azar): void {
  for (const [quien, a] of Object.entries(partida.aduanas ?? {})) {
    if (esMia(partida, quien) && !esUnionAduanera(quien)) continue;
    for (const [contra, suyos] of Object.entries(a.contra ?? {})) {
      const dano = Object.values(suyos).some((x) => x.responde)
        ? danoDeAhora(partida, quien, contra)
        : 0;
      for (const [g, x] of Object.entries(suyos)) {
        if (!x.responde) continue;
        const cansado = sumarMeses(x.desde, P.dura) < partida.fecha && azar.probabilidad(P.cansa);
        // (Por una ayuda a la exportación, mientras siga; por lo demás, mientras le haga daño.)
        const motivo =
          x.por?.clase === 'prima'
            ? sigue(partida, contra, x.por)
            : dano > P.quita * (x.dano ?? P.desde);
        if (!cansado && motivo) continue;
        if (sumarMeses(x.desde, 2) > partida.fecha) continue;
        const cambio: CambioArancel = { contra, grupo: g as Grupo, valor: 0 };
        const datos = datosDelCambio(partida, quien, cambio);
        poner(partida, quien, cambio);
        if (!esMia(partida, contra)) continue;
        const resto = { ...datos };
        delete resto.union;
        anotar(partida, yoSoy(partida), 'arancelFuera', { ...resto, con: quien }, { aviso: true });
      }
    }
  }
}

// ── Lo que hacen por su cuenta ──

function iniciativas(partida: Partida, azar: Azar): void {
  const vistas = new Set<string>();
  const mia = aduanaDe(partida, yoSoy(partida));
  for (const pais of Object.keys(partida.paises)) {
    const aduana = aduanaDe(partida, pais);
    if (vistas.has(aduana)) continue;
    vistas.add(aduana);
    if (aduana === mia && !esUnionAduanera(aduana)) continue;
    if (!decidePorSuCuenta(aduana)) continue;
    const cabeza = cabezaDe(partida, aduana);
    const estado = partida.paises[cabeza];
    if (!conComercio(estado) || !conRamas(estado)) continue;
    const a = partida.aduanas?.[aduana];
    if (a?.sube) {
      const [meses, quita] = I.baja as [number, number];
      if (sumarMeses(a.sube.desde, meses) < partida.fecha && azar.probabilidad(quita)) {
        const { cambio } = a.sube;
        delete a.sube;
        if (valorDeAhora(partida, aduana, cambio) > valorDe(cambio)) poner(partida, aduana, cambio);
        limpiar(partida, aduana);
      }
      continue;
    }
    const paro = Math.max(0, 100 * paroCiclico(estado.economia));
    const veces = aduana === mia ? I.enLaUnion : 1;
    if (!azar.probabilidad((veces * (I.anio + I.paro * paro)) / 12)) continue;
    const c = loQueSubiria(partida, aduana, cabeza, azar);
    if (!c) continue;
    if (aduana === mia) {
      proponer(partida, mia as UnionAduanera, c, azar);
      continue;
    }
    const vuelta = { ...c, valor: valorDeAhora(partida, aduana, c) } as CambioArancel;
    const datos = datosDelCambio(partida, aduana, c);
    poner(partida, aduana, c);
    if ('contra' in c) recordar(partida, aduana, c.contra, 'arancel');
    aduanaDeLa(partida, aduana).sube = { desde: partida.fecha, cambio: vuelta };
    paraMirar(partida, aduana, medidaDe(c));
    contarlo(partida, aduana, c, datos);
  }
}
/** Lo que subiría un país: donde peor le van las cosas, contra todos o contra quien más se lo vende. */
function loQueSubiria(
  partida: Partida,
  aduana: string,
  cabeza: string,
  azar: Azar,
): CambioArancel | null {
  const vende = loQueVendePorGrupos(partida);
  const pesa = GRUPOS.map((g) => ({
    g,
    n: pesaElGrupo(partida, cabeza, g) + 0.01 * azar.siguiente(),
  }))
    .filter(({ g }) => g !== 'materias')
    .sort((x, y) => y.n - x.n);
  const grupo = pesa[azar.entero(0, 2)]!.g;
  const puntos = azar.entero(I.puntos[0]!, I.puntos[1]!);
  if (!azar.probabilidad(I.contra)) {
    const ahora = valorDeAhora(partida, aduana, { general: grupo, valor: 0 });
    return { general: grupo, valor: Math.min(LIMITE_ARANCEL, Math.round(ahora + puntos)) };
  }
  const venden = new Map<string, number>();
  for (const de of Object.keys(partida.paises)) {
    if (hayTratado(partida, cabeza, de)) continue;
    const n = vendiaEn2010(de) * parteDe(de, cabeza) * vende(de)[grupo];
    venden.set(aduanaDe(partida, de), (venden.get(aduanaDe(partida, de)) ?? 0) + n);
  }
  // (Antes a un rival que a un aliado.)
  const nota = ([con, n]: [string, number]): number =>
    n * (1.15 - opinionDeLa(partida, con, aduana) / 100);
  const quienes = [...venden].sort((x, y) => nota(y) - nota(x)).slice(0, 3);
  if (!quienes.length) return null;
  return { contra: azar.elegir(quienes)[0], grupo, valor: puntos + 5 };
}
/** Un país de la unión del jugador pide un cambio: se vota, y el jugador decide su voto. */
function proponer(partida: Partida, union: UnionAduanera, c: CambioArancel, azar: Azar): void {
  if (partida.votaciones?.some((v) => v.union === union)) return;
  const yo = yoSoy(partida);
  const quieren = paisesDeLaAduana(partida, union).filter(
    (id) => id !== yo && partida.paises[id]?.economia && gusta(partida, id, union, c) > 0,
  );
  if (!quieren.length) return;
  const pide = azar.elegir(quieren);
  const fecha = sumarMeses(partida.fecha, V.meses);
  partida.votaciones = [
    ...(partida.votaciones ?? []),
    { id: nuevaId(partida), union, pide, cambio: c, fecha },
  ];
  anotar(
    partida,
    yo,
    'unionPropone',
    { ...datosDelCambio(partida, union, c), union, pide, fecha },
    { aviso: true },
  );
}
/** Se cuenta lo que hace otro si le toca al país del jugador. */
function contarlo(partida: Partida, aduana: string, c: CambioArancel, datos: HechoComercio): void {
  const yo = yoSoy(partida);
  const mia = aduanaDe(partida, yo);
  const paga =
    'contra' in c ? c.contra === mia : !hayTratado(partida, cabezaDe(partida, aduana), yo);
  const parte = suma(paisesDeLaAduana(partida, aduana).map((a) => parteDe(yo, a))) / 100;
  if (!paga || parte < I.llega) return;
  const resto = { ...datos };
  delete resto.union;
  anotar(
    partida,
    yo,
    'arancelRecibe',
    { ...resto, con: aduana, ...(esUnionAduanera(mia) ? { union: mia } : {}), parte },
    { intensidad: 3, aviso: true, importante: 'contra' in c },
  );
}

// ── Cada día y cada mes ──

function fallar(partida: Partida, q: Queja, azar: Azar): void {
  const yo = yoSoy(partida);
  const [mia, suya] = [esMia(partida, q.contra), esMia(partida, q.de)];
  if (!sigue(partida, q.contra, q.medida)) return cerrarQueja(partida, q);
  const gana = azar.probabilidad(O.pierde[q.medida.clase as ClaseMedida]);
  if (mia || suya) {
    if (gana && mia && !esUnionAduanera(q.contra)) q.hasta = sumarMeses(partida.fecha, O.plazo);
    anotar(
      partida,
      yo,
      'omcFallo',
      {
        con: mia ? q.de : q.contra,
        grupo: q.medida.grupo,
        medida: q.medida.clase,
        gana,
        denuncia: q.de,
        ...(q.hasta ? { fecha: q.hasta } : {}),
      },
      { intensidad: 3, aviso: true, importante: true },
    );
  }
  if (!gana) cerrarQueja(partida, q);
  else if (!q.hasta) cumplir(partida, q, azar.probabilidad(O.cumple));
}
/** ¿Sigue la barrera a la que se iba a responder? */
const hayMotivo = (partida: Partida, { a, medida }: Respuesta): boolean =>
  medida.clase === 'general'
    ? arancelesDe(partida.paises[cabezaDe(partida, a)]!)[medida.grupo] >
      arancelesDe2010(cabezaDe(partida, a), partida.paises[cabezaDe(partida, a)]!)[medida.grupo]
    : sigue(partida, a, medida);
function dia(partida: Partida, fecha: string, azar: Azar): void {
  for (const v of partida.votaciones ?? []) if (v.fecha <= fecha) votar(partida, v, azar);
  const quedan = partida.votaciones?.filter((v) => v.fecha > fecha);
  if (quedan?.length) partida.votaciones = quedan;
  else delete partida.votaciones;
  for (const q of [...(partida.quejas ?? [])]) {
    if (q.hasta) {
      if (q.hasta < fecha) cumplir(partida, q, false);
    } else if (q.fecha <= fecha) fallar(partida, q, azar);
  }
  const { responden } = partida;
  if (!responden?.some((r) => r.fecha <= fecha)) return;
  partida.responden = responden.filter((r) => r.fecha > fecha);
  if (!partida.responden.length) delete partida.responden;
  for (const r of responden) {
    if (r.fecha > fecha || !hayMotivo(partida, r)) continue;
    if (r.como === 'arancel') {
      castigar(partida, r.de, r.a, r.medida, { dano: r.dano });
      continue;
    }
    const yaEsta = partida.quejas?.some(
      (q) => q.de === r.de && q.contra === r.a && mismaMedida(q.medida, r.medida),
    );
    if (yaEsta) continue;
    const q = denunciar(partida, r.de, r.a, r.medida, azar.siguiente());
    if (!esMia(partida, r.a)) continue;
    anotar(
      partida,
      yoSoy(partida),
      'omcDenuncia',
      {
        con: r.de,
        grupo: r.medida.grupo,
        medida: r.medida.clase,
        fecha: q.fecha,
        denuncia: r.de,
      },
      { intensidad: 3, aviso: true },
    );
  }
}
export const sistemaAranceles: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      if (partida.votaciones || partida.quejas || partida.responden) dia(partida, fecha, azar);
      continue;
    }
    if (ritmo !== 'mensual') continue;
    for (const [id, a] of Object.entries(partida.aduanas ?? {})) {
      if (a.vuelve && a.vuelve <= fecha) delete a.vuelve;
      for (const [quien, hasta] of Object.entries(a.permiso ?? {})) {
        if (hasta <= fecha) delete a.permiso![quien];
      }
      if (a.permiso && !Object.keys(a.permiso).length) delete a.permiso;
      limpiar(partida, id);
    }
    iniciativas(partida, azar);
    mesDeAranceles(partida);
    mirarLoNuevo(partida, azar);
    retirar(partida, azar);
  }
};
/** Los que se han puesto barreras el uno al otro (para enseñarlos). */
export interface Barrera {
  /** Quién la pone y a quién. */
  de: string;
  a: string;
  grupo: Grupo;
  valor: number;
  desde: string;
  responde: boolean;
}
export function barrerasEntre(
  partida: Partida,
  pais: string,
): { propias: Barrera[]; ajenas: Barrera[] } {
  const mia = aduanaDe(partida, pais);
  const propias: Barrera[] = [];
  const ajenas: Barrera[] = [];
  for (const [de, { contra }] of Object.entries(partida.aduanas ?? {})) {
    for (const [a, suyos] of Object.entries(contra ?? {})) {
      const lista = de === mia ? propias : a === mia ? ajenas : null;
      if (!lista) continue;
      for (const [grupo, x] of Object.entries(suyos)) {
        lista.push({
          de,
          a,
          grupo: grupo as Grupo,
          valor: x.valor,
          desde: x.desde,
          responde: Boolean(x.responde),
        });
      }
    }
  }
  return { propias, ajenas };
}
export type { PorGrupo };
