/**
 * Lo que se paga por vender a otro país (Fase 57, tarea f57-t2): los aranceles por grupos de productos, los especiales contra un
 * país, las cuotas y las ayudas a la exportación, y lo que hacen. Una barrera protege a los sectores de casa y da ingresos, pero
 * sube los precios, encarece lo que usan otros sectores, frena la economía con los años y reduce lo que venden los demás, que
 * pueden responder. El arancel medio es el del impuesto «aranceles» (impuestos.ts). Lo que se decide está en
 * decidir-aranceles.ts. Parámetros en config/aranceles.json. Motor puro, sin interfaz.
 */
import {
  conComercio,
  loQueExporta,
  parteDe,
  provee,
  vendiaEn2010,
  type ConComercio,
} from './comercio';
import config from './config/aranceles.json';
import tratados from './config/tratados.json';
import type { CambioArancel } from './decidir-aranceles';
import { golpear, pibNominal } from './economia';
import {
  igualarArancel,
  cambiarImpuesto,
  crearImpuesto,
  parametrosDe2010,
  recaudacionCon,
  type ImpuestosPais,
} from './impuestos';
import type { EstadoPais, Partida } from './partida';
import { basesDeIngresos } from './presupuesto';
import { RAMAS, sitioDeRama, type Rama } from './ramas';
import { mapaDe, type MapaTratos } from './libre-comercio';
import { aduanaDe, paisesDeLaAduana, sinArancelesEn2010 } from './tratados';

const { efectos: E, limites: L } = config;
export type Grupo = keyof typeof config.grupos;
export const GRUPOS = Object.keys(config.grupos) as Grupo[];
export const LIMITE_ARANCEL = L.arancel;
/** Lo que dejan entrar las cuotas (parte de lo de ahora) y lo que paga cada nivel de ayuda a la exportación. */
export const CUPOS: readonly number[] = L.cupos;
export const PRIMAS: readonly number[] = L.primas;
export type PorGrupo = Partial<Record<Grupo, number>>;

const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cinco = (n: number): number => Math.round(1e5 * n) / 1e5;
const PESA = Object.fromEntries(GRUPOS.map((g) => [g, config.grupos[g].pesa])) as Readonly<
  Record<Grupo, number>
>;
const DA_UNO = suma(GRUPOS.map((g) => PESA[g] * config.grupos[g].perfil));
/** Cuánto se graba cada grupo por cada punto del arancel medio. */
const PERFIL = Object.fromEntries(
  GRUPOS.map((g) => [g, config.grupos[g].perfil / DA_UNO]),
) as Readonly<Record<Grupo, number>>;
export const ramasDelGrupo = (g: Grupo): readonly Rama[] => config.grupos[g].ramas as Rama[];
const DE_RAMA = new Map(GRUPOS.flatMap((g) => ramasDelGrupo(g).map((r) => [r, g] as const)));
/** El grupo de lo que hace un sector, si paga aranceles. */
export const grupoDe = (rama: Rama): Grupo | null => DE_RAMA.get(rama) ?? null;

/** Un arancel especial contra un país o una unión: los puntos de más (%), desde cuándo y si responde a otro. */
export interface ArancelEspecial {
  valor: number;
  desde: string;
  responde?: true;
  /** A qué responde, y lo que perdía por ello (parte de lo que vende fuera). */
  por?: Medida;
  dano?: number;
}
/** Lo que decide una aduana (un país o una unión), aparte de los aranceles generales. */
export interface Aduana {
  /** Contra quién (un país o una unión) y en qué grupos. */
  contra?: Record<string, Partial<Record<Grupo, ArancelEspecial>>>;
  /** Lo que dejan entrar las cuotas de cada grupo (parte de 0 a 1). */
  cupos?: PorGrupo;
  /** Lo que ha subido por su cuenta otro país, y cómo estaba antes. */
  sube?: { desde: string; cambio: CambioArancel };
  /** Lo que ha cambiado y aún no han mirado los demás. */
  nuevas?: Medida[];
  /** A quién puede castigar sin que le responda, y hasta cuándo: no cumplió con la OMC. */
  permiso?: Record<string, string>;
  /** Desde cuándo se puede volver a votar algo en la unión. */
  vuelve?: string;
}
/** Qué tipo de barrera es (para responder y para denunciarla). */
export type ClaseMedida = 'general' | 'contra' | 'cupo' | 'prima';
export interface Medida {
  clase: ClaseMedida;
  grupo: Grupo;
  /** Contra quién, si es especial. */
  contra?: string;
}

/** Lo que se guarda de los aranceles en el comercio de un país (ComercioPais). */
export interface ArancelesPais {
  /** El arancel general de cada grupo (%), si se ha cambiado alguno por separado. */
  aranceles?: Record<Grupo, number>;
  /** El nivel de ayuda a la exportación de cada grupo. */
  primas?: Partial<Record<Grupo, number>>;
  /** Cuánto menos vende a cada país por lo que le hacen pagar (logaritmo). */
  frenos?: Record<string, number>;
  /** Lo que ha subido cada barrera del país frente a 2010 (logaritmo). */
  barreras?: PorGrupo;
  /** Lo que pierde fuera cada grupo por las barreras de los demás (logaritmo). */
  golpes?: PorGrupo;
  /** Lo que ya ha notado: en los precios (por los especiales y las cuotas) y en lo que produce. */
  encarece?: number;
  lastre?: number;
  /** Lo que recaudan al año los aranceles especiales y lo que cuestan las ayudas (dólares de 2010). */
  recauda?: number;
  ayuda?: number;
}

// ── Los aranceles de un país ──

const conImpuestos = (estado: Pick<EstadoPais, 'presupuesto'>): ImpuestosPais | null =>
  estado.presupuesto?.impuestos ?? null;
/** El arancel medio de un país (%). (Hay quien no recauda nada con él: eso no lo quita.) */
export function arancelMedio(estado: Pick<EstadoPais, 'presupuesto'>): number {
  const i = conImpuestos(estado);
  return i && i.activos.aranceles !== false ? (i.simples.aranceles ?? 0) : 0;
}
const mediaDe = (suyos: Readonly<Record<Grupo, number>>): number =>
  suma(GRUPOS.map((g) => PESA[g] * suyos[g]));
/** El arancel general de cada grupo (%): los que ha puesto el país, o los normales para su arancel medio. */
export function arancelesDe(
  estado: Pick<EstadoPais, 'presupuesto' | 'comercio'>,
): Record<Grupo, number> {
  const medio = arancelMedio(estado);
  const suyos = estado.comercio?.aranceles;
  const media = suyos ? mediaDe(suyos) : 0;
  return Object.fromEntries(
    GRUPOS.map((g) => [
      g,
      Math.min(L.arancel, media > 1e-6 ? (suyos![g] * medio) / media : medio * PERFIL[g]),
    ]),
  ) as Record<Grupo, number>;
}
/** Al cargar una partida anterior: el arancel de cada unión es el mismo en todos sus países. */
export function igualarAranceles({ paises }: Pick<Partida, 'paises'>): void {
  for (const [id, estado] of Object.entries(paises)) {
    const i = conImpuestos(estado);
    if (i && !estado.comercio?.aranceles) igualarArancel(i, id);
  }
}
/** Lo más que encarece comprar algo que ya casi no llega (logaritmo), y la parte de los servicios en lo que se vende. */
const TOPE = tratados.sanciones.tope;
const PARTE_SERVICIOS = tratados.efectos.parteServicios;
const de2010 = new Map<string, Record<Grupo, number>>();
/** Lo que pagaba cada grupo en 2010 (%). */
export function arancelesDe2010(
  pais: string,
  estado: Pick<EstadoPais, 'presupuesto'>,
): Record<Grupo, number> {
  const vistos = de2010.get(pais);
  if (vistos) return vistos;
  const i = conImpuestos(estado);
  const medio = i ? (parametrosDe2010(pais, i.nivel).simples.aranceles ?? 0) : 0;
  const suyos = Object.fromEntries(
    GRUPOS.map((g) => [g, Math.min(L.arancel, medio * PERFIL[g])]),
  ) as Record<Grupo, number>;
  if (i) de2010.set(pais, suyos);
  return suyos;
}
/** Cambia el arancel general de un grupo en un país: con él cambia el medio, que es el del impuesto. */
export function ponerArancel(estado: ConComercio, grupo: Grupo, valor: number): void {
  const i = conImpuestos(estado);
  if (!i) return;
  const suyos = arancelesDe(estado);
  suyos[grupo] = Math.round(10 * entre(valor, 0, L.arancel)) / 10;
  const medio = Math.round(1000 * mediaDe(suyos)) / 1000;
  estado.comercio.aranceles = suyos;
  if (i.activos.aranceles) cambiarImpuesto(i, 'aranceles', medio);
  else if (medio > 0) crearImpuesto(i, 'aranceles', medio);
}
/** El arancel medio que quedaría si un grupo pasara a otro valor (%). */
export const medioCon = (
  estado: Pick<EstadoPais, 'presupuesto' | 'comercio'>,
  grupo: Grupo,
  valor: number,
): number => mediaDe({ ...arancelesDe(estado), [grupo]: valor });

type ConAduanas = Pick<
  Partida,
  'aduanas' | 'tratados' | 'rotos' | 'sanciones' | 'castigos' | 'convenios' | 'organizaciones'
>;
/** Los puntos de más que paga lo que vende `de` al entrar en `a` (%), aparte del arancel general. */
export function especialDe(partida: ConAduanas, a: string, de: string, g: Grupo): number {
  const contra = partida.aduanas?.[aduanaDe(partida, a)]?.contra;
  if (!contra) return 0;
  return (
    (contra[de]?.[g]?.valor ?? 0) +
    (contra[aduanaDe(partida, de)]?.[g]?.valor ?? 0) * (aduanaDe(partida, de) === de ? 0 : 1)
  );
}

// ── Lo que hacen ──

/** Lo que hay puesto en un país, para medirlo (lo de ahora, o lo que se piensa poner). */
export interface Politica {
  generales: Readonly<Record<Grupo, number>>;
  /** Los especiales, por aduana. */
  contra: Readonly<Record<string, PorGrupo>>;
  cupos: Readonly<PorGrupo>;
  /** Los tratados y las sanciones con los demás. */
  tratos: MapaTratos;
}
export function politicaDe(partida: ConAduanas, pais: string, estado: ConComercio): Politica {
  const aduana = partida.aduanas?.[aduanaDe(partida, pais)];
  return {
    generales: arancelesDe(estado),
    contra: Object.fromEntries(
      Object.entries(aduana?.contra ?? {}).map(([quien, suyos]) => [
        quien,
        Object.fromEntries(Object.entries(suyos).map(([g, x]) => [g, x.valor])),
      ]),
    ),
    cupos: aduana?.cupos ?? {},
    tratos: mapaDe(partida),
  };
}
/** ¿Ha cambiado algo en lo que se paga por entrar en un país desde 2010? */
function haCambiado(
  pais: string,
  estado: ConComercio,
  { generales, contra, cupos, tratos }: Politica,
) {
  const antes = arancelesDe2010(pais, estado);
  return (
    tratos.cambia(pais) ||
    Object.keys(contra).length > 0 ||
    Object.values(cupos).some((n) => n < 1) ||
    GRUPOS.some((g) => Math.abs(generales[g] - antes[g]) > 0.05)
  );
}

/** Lo que hacen las barreras de un país. */
export interface Medicion {
  /** Lo que ha subido la barrera de cada grupo (logaritmo), y todas juntas sobre lo que se compra fuera. */
  barreras: Record<Grupo, number>;
  total: number;
  /** Lo que ponen los especiales y las cuotas (que no están en el impuesto). */
  extra: number;
  /** Cuánto menos le vende cada país (logaritmo) y lo que pierde cada grupo suyo. */
  frenos: Record<string, number>;
  danos: Record<string, PorGrupo>;
  /** Lo que recaudan los especiales (y lo que dejan de pagar los de un tratado nuevo), de cada dólar que se compra fuera. */
  recauda: number;
  /** La parte de lo que se compra fuera que viene de países cuyas empresas pueden invertir más que antes. */
  invierte: number;
}
/** Lo que vende fuera un país de cada grupo (parte del total). Se calcula una vez para cada uno. */
export function loQueVendePorGrupos(partida: Partida): (pais: string) => Record<Grupo, number> {
  const vistos = new Map<string, Record<Grupo, number>>();
  return (pais) => {
    let suyo = vistos.get(pais);
    if (!suyo) {
      const estado = partida.paises[pais];
      const sale = estado ? loQueExporta(partida, pais, estado) : [];
      suyo = Object.fromEntries(
        GRUPOS.map((g) => [g, suma(ramasDelGrupo(g).map((r) => sale[sitioDeRama(r)] ?? 0))]),
      ) as Record<Grupo, number>;
      vistos.set(pais, suyo);
    }
    return suyo;
  };
}
const NADA = (): Record<Grupo, number> =>
  Object.fromEntries(GRUPOS.map((g) => [g, 0])) as Record<Grupo, number>;
/** Mide las barreras de un país con una política: quién vende menos, qué se protege y cuánto cuesta. */
export function medir(
  pais: string,
  estado: ConComercio,
  politica: Politica,
  vende: (pais: string) => Record<Grupo, number>,
): Medicion {
  const antes = arancelesDe2010(pais, estado);
  const { generales, contra, cupos, tratos } = politica;
  const general = NADA();
  const cuota = NADA();
  for (const g of GRUPOS) {
    general[g] = Math.log((1 + generales[g] / 100) / (1 + antes[g] / 100));
    cuota[g] = -Math.log(Math.max(0.05, cupos[g] ?? 1)) / E.entre;
  }
  const pagado = NADA();
  const comprado = NADA();
  const frenos: Record<string, number> = {};
  const danos: Record<string, PorGrupo> = {};
  let extra = 0;
  let recauda = 0;
  let todo = 0;
  let invierte = 0;
  for (const de of provee(pais)) {
    const suyos = vende(de);
    const llega = (vendiaEn2010(de) * parteDe(de, pais)) / 100;
    const sinPagar = sinArancelesEn2010(pais, de);
    const trato = tratos.entre(pais, de);
    let resto = 1;
    const mio = contra[de];
    const union = tratos.aduana(de);
    const suya = union === de ? undefined : contra[union];
    let freno = 0;
    const dano: PorGrupo = {};
    for (const g of GRUPOS) {
      const viene = llega * suyos[g];
      const puntos = (mio?.[g] ?? 0) + (suya?.[g] ?? 0);
      const paga = 1 - (g === 'alimentos' ? trato.alimentos : trato.industria);
      const especial = puntos ? Math.log(1 + puntos / (100 + paga * generales[g])) : 0;
      // (Lo que se paga ahora frente a lo de 2010, con lo que quita un tratado o pone una sanción.)
      const barrera =
        Math.log(1 + (paga * generales[g]) / 100) -
        (sinPagar ? 0 : Math.log(1 + antes[g] / 100)) +
        paga * cuota[g] +
        especial -
        trato.acerca +
        trato.cierra;
      comprado[g] += viene;
      resto -= suyos[g];
      if (Math.abs(barrera) < 1e-9) continue;
      const notada = Math.min(TOPE, barrera);
      pagado[g] += viene * notada;
      extra += viene * (notada - (sinPagar ? 0 : general[g]));
      recauda += (viene * puntos * Math.exp(-E.entre * barrera)) / 100;
      recauda += (viene * generales[g] * (paga - (sinPagar ? 0 : 1))) / 100;
      freno += suyos[g] * barrera;
      dano[g] = cinco(notada);
    }
    // Lo que no paga aranceles: los servicios, y la energía (que solo para un embargo).
    freno +=
      Math.max(0, resto) * (trato.embargo ? trato.cierra : 0) - PARTE_SERVICIOS * trato.servicios;
    invierte += llega * trato.invierte;
    todo += llega;
    if (Math.abs(freno) * E.entre > E.minimo) {
      frenos[de] = cinco(-E.entre * freno);
      danos[de] = dano;
    }
  }
  const barreras = NADA();
  for (const g of GRUPOS) barreras[g] = comprado[g] > 0 ? cinco(pagado[g] / comprado[g]) : 0;
  const de = Math.max(1, todo);
  return {
    barreras,
    total: suma(GRUPOS.map((g) => pagado[g])) / de,
    extra: extra / de,
    frenos,
    danos,
    recauda: recauda / de,
    invierte: invierte / de,
  };
}
const quedan = (suyos: Record<Grupo, number>): PorGrupo =>
  Object.fromEntries(Object.entries(suyos).filter(([, n]) => Math.abs(n) > 5e-4));
const conAlgo = <T extends object>(x: T): T | undefined => (Object.keys(x).length ? x : undefined);

/** Un mes: se miden las barreras de todos y llegan a los precios, a lo que se compra fuera y a lo que se produce. */
export function mesDeAranceles(partida: Partida): void {
  const vende = loQueVendePorGrupos(partida);
  const frenos: Record<string, Record<string, number>> = {};
  const golpes: Record<string, Record<Grupo, number>> = {};
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conComercio(estado)) continue;
    const { comercio: x, economia } = estado;
    const politica = politicaDe(partida, pais, estado);
    const mide = haCambiado(pais, estado, politica) ? medir(pais, estado, politica, vende) : null;
    for (const [de, n] of Object.entries(mide?.frenos ?? {})) {
      (frenos[de] ??= {})[pais] = n;
      const suyo = (golpes[de] ??= NADA());
      const parte = parteDe(de, pais) / 100;
      for (const [g, barrera] of Object.entries(mide!.danos[de]!)) {
        suyo[g as Grupo] += parte * barrera;
      }
    }
    // Lo que se compra fuera, los precios y lo que se produce.
    const total = mide?.total ?? 0;
    if (Math.abs(total) > 1e-4) economia.compras = cinco(-E.total * total);
    else delete economia.compras;
    const { importaciones } = economia.demandaBase;
    const encarece = cinco(E.precios * (mide?.extra ?? 0) * (importaciones / (1 + importaciones)));
    if (encarece !== (x.encarece ?? 0)) {
      economia.preciosPendientes = (economia.preciosPendientes ?? 0) + encarece - (x.encarece ?? 0);
      if (encarece) x.encarece = encarece;
      else delete x.encarece;
    }
    const lastre = x.lastre ?? 0;
    const meta =
      (E.lastre * total - tratados.efectos.inversion * (mide?.invierte ?? 0)) *
      Math.min(0.8, importaciones);
    const nuevo = Math.abs(meta - lastre) < 2e-5 ? meta : lastre + (meta - lastre) / E.tarda;
    if (nuevo !== lastre) {
      golpear(economia, {
        capital: 0,
        productividad: Math.exp(lastre - nuevo) - 1,
        trabajo: 0,
      });
      if (nuevo) x.lastre = nuevo;
      else delete x.lastre;
    }
    const barreras = mide && conAlgo(quedan(mide.barreras));
    if (barreras) x.barreras = barreras;
    else delete x.barreras;
    // El dinero: lo que entra por los especiales y lo que cuestan las ayudas.
    const recauda = Math.round(
      (mide?.recauda ?? 0) * economia.pib * economia.demanda.importaciones,
    );
    if (recauda) x.recauda = recauda;
    else delete x.recauda;
    const ayuda = x.primas ? Math.round(loQueCuestanLasPrimas(estado, x.primas, vende(pais))) : 0;
    if (ayuda) x.ayuda = ayuda;
    else delete x.ayuda;
  }
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conComercio(estado)) continue;
    const { comercio: x } = estado;
    if (frenos[pais]) x.frenos = frenos[pais];
    else delete x.frenos;
    const suyos = golpes[pais] && conAlgo(quedan(golpes[pais]));
    if (suyos) {
      x.golpes = Object.fromEntries(Object.entries(suyos).map(([g, n]) => [g, cinco(n)]));
    } else delete x.golpes;
  }
}
/** Lo que cuestan al año unas ayudas a la exportación (dólares de 2010). */
export const loQueCuestanLasPrimas = (
  { economia }: ConComercio,
  primas: Partial<Record<Grupo, number>>,
  vende: Readonly<Record<Grupo, number>>,
): number =>
  economia.pib *
  economia.demanda.exportaciones *
  suma(GRUPOS.map((g) => vende[g] * (PRIMAS[primas[g] ?? 0] ?? 0)));

/** Lo que recaudan al año los aranceles de un país, con los especiales (dólares corrientes). */
export function loQueRecaudan(estado: ConComercio, medio = arancelMedio(estado)): number {
  const i = conImpuestos(estado);
  const nominal = pibNominal(estado.economia) / Math.max(1, estado.economia.pib);
  return (
    (i ? recaudacionCon('aranceles', medio, i, basesDeIngresos(estado.economia)) : 0) +
    (estado.comercio.recauda ?? 0) * nominal
  );
}
/** Los países a los que afecta lo que decide el de un país: los de su unión, o él solo. */
export const conElla = (partida: Partida, pais: string): readonly string[] =>
  paisesDeLaAduana(partida, aduanaDe(partida, pais));
export const SECTORES_CON_ARANCEL: readonly Rama[] = RAMAS.filter((r) => DE_RAMA.has(r));
