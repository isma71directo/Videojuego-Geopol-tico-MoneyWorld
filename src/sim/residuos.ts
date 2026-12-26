/**
 * Los residuos nucleares (Fase 47; pregunta 9, opción A): lo que gastan las centrales se queda en ellas hasta que no
 * cabe. Se puede hacer sitio con contenedores, llevarlo a un almacén de una región, enterrarlo para siempre o mandarlo
 * a tratar a otro país. Si no hay sitio, las centrales van parando. Y lo que pasa con ellas en un accidente.
 * Motor puro, sin interfaz; los parámetros, en config/residuos.json.
 */
import config from './config/residuos.json';
import { sumarMeses } from './efectos';
import type { Energia, EstadoConEnergia } from './energia';
import { centralesDe2010, energiaDe2010 } from './energia-2010';
import { paisDe, zonasDe, type InfraCompleta, type TipoInfra } from './infraestructuras';
import type { Partida } from './partida';

const A = config.amplia;
const F = config.fuera;
const L = config.almacenes;
const N = config.llenos;
const Q = config.riesgo;
const X = config.accidente;

export interface Residuos {
  /** Las toneladas guardadas (sin las enterradas) y las que ya están enterradas para siempre. */
  hay: number;
  fondo?: number;
  /** Las que cabían en las centrales en 2010, y el sitio que se ha hecho después con contenedores. */
  caben: number;
  contenedores?: number;
  /** El sitio que se está haciendo. */
  amplia?: { t: number; hasta: string };
  /** El país que las trata, si se mandan fuera (o el propio, si sabe). */
  fuera?: string;
  /** Lo que se gastaba en tratarlas en 2010 ($ al año): ya está en las cuentas. */
  pagaba?: number;
  /** Lo que se paga hoy de más o de menos ($ al año). */
  gasto?: number;
  /** La parte de las centrales parada porque no cabe más (de 0 a 1). */
  para?: number;
  /** Tras un accidente, la parte parada para revisarla y hasta cuándo. */
  revisa?: { parte: number; hasta: string };
  /** Cuándo se avisó de que quedaba poco sitio. */
  aviso?: string;
}
export type ConResiduos = EstadoConEnergia & { energia: Energia & { residuos: Residuos } };
export const conResiduos = <E extends EstadoConEnergia>(estado: E): estado is E & ConResiduos =>
  !!estado.energia.residuos;

export type TipoAlmacen = 'almacenNuclear' | 'almacenProfundo';
export const ALMACENES: readonly TipoAlmacen[] = ['almacenNuclear', 'almacenProfundo'];
export const esAlmacen = (tipo: TipoInfra): tipo is TipoAlmacen =>
  tipo === 'almacenNuclear' || tipo === 'almacenProfundo';

const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cifras = (n: number): number => Math.round(n * 100) / 100 || 0;
/** Los TWh al año de un megavatio nuclear que trabaja casi siempre. */
const POR_MW = 0.0075;

const nucleares = (estado: InfraCompleta): number =>
  suma(estado.infraestructuras.redes.nuclear.cap);
/** Lo que se gastaba al año en 2010 (toneladas), o lo que gastan las centrales que hay, si no había. */
const alAnioEn2010 = (estado: InfraCompleta): number =>
  config.produce *
  ((energiaDe2010(paisDe(estado, zonasDe(estado)))?.genera.nuclear ?? 0) ||
    nucleares(estado) * POR_MW);

// ── Empezar ──

/** Pone los residuos de 2010 a quien los tiene. */
export function ponerResiduos(paises: Partida['paises']): void {
  for (const [pais, { energia }] of Object.entries(paises)) {
    if (!energia || energia.residuos) continue;
    const genera = energiaDe2010(pais)?.genera.nuclear ?? 0;
    const suyo = (config.hay2010 as unknown as Record<string, [number, number]>)[pais];
    if (!suyo && !(genera > 0)) continue;
    const al = config.produce * genera;
    const [hay, anios] = suyo ?? [config.general[0]! * al, config.general[1]!];
    const fuera = (F.en2010 as Record<string, string>)[pais];
    energia.residuos = {
      hay,
      caben: Math.round(hay + anios * al + (al > 0 ? 0 : 0.1 * hay)),
      ...(fuera ? { fuera, pagaba: Math.round(F.parte * al * precioFuera(pais, fuera)) } : {}),
    };
  }
}
/** Las primeras centrales nucleares de un país: empieza a haber residuos. */
const vacios = (): Residuos => ({ hay: 0, caben: 0 });

// ── Lo que hay y lo que cabe ──

/** Lo que cabe en un almacén de los de una vez (toneladas), y cuántos se pueden pedir. */
export function toneladasDeUno(estado: InfraCompleta): number {
  const [min, max] = L.limites as [number, number];
  return Math.round(entre(L.anios * alAnioEn2010(estado), min, max) / 50) * 50;
}
export const ALMACENES_DE_UNA_VEZ = L.cuantos;

export interface SitioDeResiduos {
  /** Lo que se gasta al año (toneladas), y lo que se llevan fuera. */
  alAnio: number;
  fuera: number;
  centrales: number;
  contenedores: number;
  almacen: number;
  /** Lo que cabe para siempre, y lo que ya se ha enterrado. */
  profundo: number;
  fondo: number;
  caben: number;
  /** De 0 a 1 (y más). */
  lleno: number;
  /** Los años que faltan para que no quepa más; null si no se llena. */
  anios: number | null;
}
export function sitioDeResiduos(estado: EstadoConEnergia): SitioDeResiduos {
  const { energia, infraestructuras: i } = estado;
  const r = energia.residuos ?? vacios();
  const pais = paisDe(estado, zonasDe(estado));
  const era = suma(centralesDe2010(pais, 'nuclear') ?? []);
  // (Las centrales nuevas traen su propio sitio.)
  const nuevas = Math.max(0, nucleares(estado) - era);
  const centrales = r.caben + config.aniosNuevas * config.produce * POR_MW * nuevas;
  const contenedores = r.contenedores ?? 0;
  const almacen = suma(i.redes.almacenNuclear.cap);
  const profundo = suma(i.redes.almacenProfundo.cap);
  const fondo = r.fondo ?? 0;
  const caben = centrales + contenedores + almacen;
  const alAnio = config.produce * energia.genera.nuclear;
  const fuera = r.fuera ? F.parte * alAnio + F.guardado * r.hay : 0;
  const entierran = Math.min(L.entierra * profundo, Math.max(0, profundo - fondo));
  const queda = caben - r.hay;
  const crece = alAnio - fuera - entierran;
  return {
    alAnio,
    fuera,
    centrales,
    contenedores,
    almacen,
    profundo,
    fondo,
    caben,
    lleno: caben > 0 ? r.hay / caben : r.hay > 0 ? 1 : 0,
    // (Lo que se entierra se acaba al llenarse el almacén.)
    anios:
      queda <= 0
        ? 0
        : crece > 0.5
          ? queda / crece
          : alAnio - fuera > 0.5
            ? (queda + profundo - fondo) / (alAnio - fuera)
            : null,
  };
}
/** Las nucleares que pueden trabajar hoy: sin las paradas por no tener sitio o para revisarlas. */
export const nuclearesQueTrabajan = ({ residuos }: Pick<Energia, 'residuos'>): number =>
  (1 - (residuos?.para ?? 0)) * (1 - (residuos?.revisa?.parte ?? 0));

/** Lo que cambian los residuos el riesgo de accidente (1, como en 2010). */
export function riesgoPorResiduos(estado: EstadoConEnergia): number {
  const { residuos } = estado.energia;
  if (!residuos) return 1;
  const s = sitioDeResiduos(estado);
  const cuanto = (lleno: number): number => 1 + Q.lleno * Math.max(0, Math.min(1, lleno) - Q.desde);
  const era = alLlenarEn2010(estado);
  const apretados = cuanto(s.lleno) / cuanto(era);
  const contenedores = 1 + (Q.contenedores * s.contenedores) / Math.max(1, s.centrales);
  const enterrado = 1 - (Q.enterrado * s.fondo) / Math.max(1, s.fondo + residuos.hay);
  return apretados * contenedores * enterrado;
}
function alLlenarEn2010(estado: InfraCompleta): number {
  const pais = paisDe(estado, zonasDe(estado));
  const suyo = (config.hay2010 as unknown as Record<string, [number, number]>)[pais];
  if (!suyo) return Q.desde;
  return suyo[0] / Math.max(1, suyo[0] + suyo[1] * alAnioEn2010(estado));
}

// ── Lo que cuesta ──

const precioFuera = (pais: string, quien: string): number =>
  quien === pais ? F.enCasa : F.tonelada;
/** Quién trata los residuos de un país: el propio, si ya lo hacía, o uno de los que lo hacen para otros. */
export const quienLosTrata = (pais: string): readonly string[] => {
  const suyo = (F.en2010 as Record<string, string>)[pais];
  return suyo === pais ? [pais] : F.quien;
};
/** Lo que se paga al año a un país por tratarlos ($ de 2010). */
export const costeDeTratar = (estado: EstadoConEnergia, pais: string, quien: string): number =>
  Math.round(
    (sitioDeResiduos(estado).alAnio * F.parte + loGuardado(estado)) * precioFuera(pais, quien),
  );
const loGuardado = ({ energia }: EstadoConEnergia): number =>
  F.guardado * (energia.residuos?.hay ?? 0);
/** La multa por dejar de mandárselos ($ de 2010). */
export const multaPorDejarlo = (estado: EstadoConEnergia, pais: string): number => {
  const fuera = estado.energia.residuos?.fuera;
  return fuera && fuera !== pais ? Math.round(F.multa * costeDeTratar(estado, pais, fuera)) : 0;
};
/** El sitio que se puede hacer con contenedores (toneladas) para unos años, y lo más que se puede. */
export function contenedoresPara(estado: EstadoConEnergia, anios: number): number {
  const s = sitioDeResiduos(estado);
  const queda = Math.max(0, (A.tope - 1) * s.centrales - s.contenedores);
  const al = Math.max(s.alAnio, 0.5 * alAnioEn2010(estado));
  return Math.round(Math.min(queda, al * anios) / 10) * 10;
}
export const costeDeContenedores = (t: number): number => Math.round(t * A.tonelada);

/** Lo que baja la popularidad un almacén: menos donde vive poca gente. */
export function gustoDelAlmacen(
  tipo: TipoAlmacen,
  gente: number,
  uno: number,
  plazas: number,
): [number, number] {
  const { popularidad, gente: porGente } = L[tipo];
  const tamano = 0.8 + 0.1 * Math.max(1, plazas / Math.max(1, uno));
  const n = (x: number): number => Math.round(10 * x) / 10 || 0;
  return [n((popularidad[0]! + porGente * gente) * tamano), popularidad[1]!];
}

// ── Cada mes ──

export type CambioDeSitio = 'casi' | 'lleno';
/** Pasa un mes. Devuelve si acaba de quedar poco sitio o de llenarse. */
export function mesDeResiduos(estado: EstadoConEnergia, fecha: string): CambioDeSitio | null {
  const { energia, infraestructuras: i } = estado;
  if (!energia.residuos) {
    if (!(energia.genera.nuclear > 0)) return null;
    energia.residuos = vacios();
  }
  const r = energia.residuos;
  if (r.amplia && r.amplia.hasta <= fecha) {
    r.contenedores = (r.contenedores ?? 0) + r.amplia.t;
    delete r.amplia;
  }
  if (r.revisa && r.revisa.hasta <= fecha) delete r.revisa;
  const s = sitioDeResiduos(estado);
  let hay = r.hay + (s.alAnio - s.fuera) / 12;
  const entierran = Math.min(
    hay,
    (L.entierra * s.profundo) / 12,
    Math.max(0, s.profundo - s.fondo),
  );
  if (entierran > 0) {
    r.fondo = cifras(s.fondo + entierran);
    hay -= entierran;
  }
  r.hay = cifras(entre(hay, 0, Math.max(s.caben, r.hay)));
  // (Lo que hay en el almacén, para las cuentas de los edificios.)
  i.usan.almacenNuclear = Math.round(Math.min(s.almacen, r.hay));
  i.usan.almacenProfundo = Math.round(r.fondo ?? 0);
  const pais = paisDe(estado, zonasDe(estado));
  const gasto = (r.fuera ? costeDeTratar(estado, pais, r.fuera) : 0) - (r.pagaba ?? 0);
  if (gasto) r.gasto = Math.round(gasto * estado.economia.nivelPrecios);
  else delete r.gasto;
  // ¿Cabe lo que se gasta?
  const lleno = nucleares(estado) > 0 && r.hay >= s.caben - 0.02;
  const para = entre((r.para ?? 0) + (lleno ? N.para : -N.vuelve), 0, 1);
  const empieza = lleno && !r.para;
  if (para > 0) r.para = Math.round(1000 * para) / 1000;
  else delete r.para;
  if (empieza) return 'lleno';
  const avisado = r.aviso !== undefined && sumarMeses(r.aviso, N.meses) > fecha;
  if (!lleno && energia.genera.nuclear > 0 && r.hay / s.caben >= N.aviso && !avisado && !r.amplia) {
    r.aviso = fecha;
    return 'casi';
  }
  return null;
}
/** Lo que se paga al año, de más o de menos que en 2010, por tratarlos. */
export const gastoEnResiduos = ({ residuos }: Pick<Energia, 'residuos'>): number =>
  residuos?.gasto ?? 0;

// ── Un accidente ──

export interface AccidenteNuclear {
  region: string;
  /** Los megavatios que no vuelven a abrir. */
  mw: number;
  /** La parte de las demás que para, y los meses. */
  parte: number;
  meses: number;
}
/** Un accidente nuclear: dónde (según lo que hay y cómo está), lo que se pierde y lo que se revisa. */
export function trasElAccidente(
  estado: EstadoConEnergia,
  intensidad: number,
  lugar: number,
  fecha: string,
): AccidenteNuclear | null {
  const { energia, infraestructuras: i } = estado;
  const { cap, estado: como } = i.redes.nuclear;
  const pesos = cap.map((n, k) => n * (130 - como[k]!));
  let resto = lugar * suma(pesos);
  let k = pesos.findIndex((n) => (resto -= n) <= 0 && n > 0);
  if (k < 0) k = cap.indexOf(Math.max(...cap));
  if (!(cap[k]! > 0)) return null;
  const mw = Math.round(X.cierra[intensidad - 1]! * cap[k]!);
  cap[k] = cap[k]! - mw;
  const parte = X.revisa[intensidad - 1]!;
  const meses = X.meses[intensidad - 1]!;
  const r = (energia.residuos ??= vacios());
  r.revisa = { parte, hasta: sumarMeses(fecha, meses) };
  return { region: zonasDe(estado)[k]!, mw, parte, meses };
}
