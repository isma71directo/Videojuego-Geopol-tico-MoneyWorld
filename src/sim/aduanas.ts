/**
 * Las aduanas (0.60.3): cuánto se controla lo que llega de fuera. Con más control entra menos contrabando (que no paga impuestos,
 * quita ventas a las fábricas del país y trae inseguridad), pero las mercancías esperan más en la frontera y se vende menos fuera.
 *
 * Solo pasa por la aduana lo que se compra a países con los que no hay una unión aduanera. Todo se mide frente a 2010: si no se
 * decide nada, solo cambia con los aranceles (más altos, más contrabando) y con la calidad de los servicios de Interior. Solo se
 * lleva la cuenta del país del jugador. Motor puro, sin interfaz; los parámetros, en config/aduanas.json.
 */
import { cambiarPopularidad } from './acontecimientos';
import { arancelMedio } from './aranceles';
import { conComercio, sociosDe, type ConComercio } from './comercio';
import config from './config/aduanas.json';
import { sumarMeses } from './efectos';
import { tipoEfectivoDe } from './impuestos';
import type { Partida } from './partida';
import type { Rama } from './ramas';
import { aduanaDe } from './tratados';

const {
  contrabando: C,
  espera: W,
  nivel: N,
  rapida: V,
  modernas: M,
  foco: F,
  danos: D,
  sucesos: S,
  salidas: A,
} = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
export const tres = (n: number): number => Math.round(1000 * n) / 1000 || 0;

export type NivelControl = 0 | 1 | 2 | 3;
export const NIVELES_CONTROL: readonly NivelControl[] = [0, 1, 2, 3];
/** Lo que se busca más: cada cosa hace un daño distinto. */
export const FOCOS = ['drogas', 'tabaco', 'copias'] as const;
export type Foco = (typeof FOCOS)[number];
export type QueAlijo = Foco | 'armas';
export type SalidaAduana = 'prensa' | 'pista' | 'investigar' | 'relevar' | 'callar';
export const SALIDAS_ADUANA: Record<'alijo' | 'soborno', readonly SalidaAduana[]> = {
  alijo: ['prensa', 'pista'],
  soborno: ['investigar', 'relevar', 'callar'],
};
export interface PlanAduanas {
  nivel: NivelControl;
  foco?: Foco;
  /** Las empresas de confianza pasan sin esperar. */
  rapida?: true;
}
export interface SucesoAduana {
  que: 'alijo' | 'soborno';
  /** Lo que se ha encontrado, si es un alijo. */
  de?: QueAlijo;
  hasta: string;
}
export interface Aduanas extends PlanAduanas {
  /** Cómo estaba todo en 2010: el arancel medio (%), el contrabando (%) y las horas de espera. */
  en2010: { arancel: number; contrabando: number; espera: number };
  /** La parte de lo que llega que entra sin pagar (%), y lo que se espera de media en la frontera (horas). */
  contrabando: number;
  espera: number;
  desde?: string;
  /** Los escáneres y los programas nuevos: hasta cuándo se instalan, o si ya funcionan. */
  modernas?: { hasta: string; lista?: true };
  /** Lo que ha cambiado por un tiempo, después de un alijo o de un caso de sobornos. */
  cambia?: { contrabando?: number; espera?: number; hasta: string }[];
  suceso?: SucesoAduana;
  ultimo?: string;
  colas?: string;
  /** Lo que ya se nota: ventas (logaritmo), precios, contrabando de más (puntos) y sectores (parte). */
  vende?: number;
  precios?: number;
  nota?: number;
  sectores?: Partial<Record<Rama, number>>;
  /** Lo que cuesta al Estado al año, menos lo que se cobra de más (dólares de 2010). */
  paga?: number;
}
export type ConAduanas = ConComercio & { comercio: { aduanas: Aduanas } };
export const conAduanas = (estado: Partida['paises'][string] | undefined): estado is ConAduanas =>
  conComercio(estado) && estado.comercio.aduanas !== undefined;
/** Lo que se cuenta en las noticias. */
export interface HechoAduanas {
  plan?: PlanAduanas;
  antes?: PlanAduanas;
  suceso?: SucesoAduana;
  salida?: SalidaAduana;
  sale?: boolean;
  horas?: number;
}

// ── Cómo están ──

/** Lo buenos que son los servicios de Interior del país (0 a 100). */
const calidadDe = ({ presupuesto }: Pick<ConComercio, 'presupuesto'>): number =>
  presupuesto?.servicios?.calidad.interior ?? 50;
type Como = PlanAduanas & Pick<Aduanas, 'modernas' | 'cambia'>;
const deUnTiempo = ({ cambia }: Como, que: 'contrabando' | 'espera'): number =>
  (cambia ?? []).reduce((n, c) => n * (c[que] ?? 1), 1);
/** El contrabando (%) y la espera (horas) a los que se llega con un plan. */
export function haciaDondeVan(
  estado: ConComercio,
  x: Como,
  arancel2010: number,
): { contrabando: number; espera: number } {
  const falta = 100 - calidadDe(estado);
  const sube = Math.exp(C.porArancel * (arancelMedio(estado) - arancel2010));
  const nuevas = x.modernas?.lista;
  return {
    contrabando: tres(
      Math.min(
        C.maximo,
        (C.base + C.porCalidad * falta) *
          sube *
          N.contrabando[x.nivel]! *
          (x.rapida ? V.contrabando : 1) *
          (nuevas ? M.contrabando : 1) *
          deUnTiempo(x, 'contrabando'),
      ),
    ),
    espera: tres(
      Math.min(
        W.maximo,
        (W.base + W.porCalidad * falta) *
          N.espera[x.nivel]! *
          (x.rapida ? V.espera : 1) *
          (nuevas ? M.espera : 1) *
          deUnTiempo(x, 'espera'),
      ),
    ),
  };
}
/** La parte de lo que se compra fuera que pasa por la aduana (tanto por uno): lo de la propia unión, no. */
export function loQuePasa(
  partida: Pick<Partida, 'paises' | 'organizaciones'>,
  pais: string,
): number {
  const socios = sociosDe(partida, pais);
  if (!socios?.compra) return 0;
  const suya = aduanaDe(partida, pais);
  const dentro = socios.lista.reduce(
    (n, s) => n + (aduanaDe(partida, s.pais) === suya ? s.compra : 0),
    0,
  );
  return entre(1 - dentro / socios.compra, 0, 1);
}
/** Lo que llega por la aduana al año (dólares de 2010). */
const valeLoQuePasa = (estado: ConComercio, pasa: number): number =>
  estado.economia.pib * estado.economia.demanda.importaciones * pasa;
/** Lo que deja de cobrar el Estado de cada cosa que entra sin pagar (tanto por uno): el arancel y el IVA. */
const seDejaDeCobrar = (estado: ConComercio): number => {
  const i = estado.presupuesto?.impuestos;
  return (
    (arancelMedio(estado) + (i && i.activos.iva !== false ? tipoEfectivoDe('iva', i) : 0)) / 100
  );
};
/** Cuánto pesa cada daño según lo que se busca más. */
const pesa = (foco: Foco | undefined, suyo: Foco): number =>
  foco === undefined ? 1 : foco === suyo ? F.suyo : F.demas;

export interface LoDeLaAduana {
  contrabando: number;
  espera: number;
  /** La parte de lo que se compra fuera que pasa por la aduana (tanto por uno). */
  pasa: number;
  /** Lo que se pierde de impuestos al año (dólares de 2010). */
  pierde: number;
  /** Lo que cuesta tener ese control frente a 2010 (dólares de 2010 al año). */
  cuesta: number;
  /** Frente a 2010: ventas fuera y precios (tanto por uno), y popularidad (puntos). */
  vende: number;
  precios: number;
  popularidad: number;
  sectores: Partial<Record<Rama, number>>;
}
/** Lo que supone un contrabando y una espera con un plan. */
export function loQueSupone(
  partida: Pick<Partida, 'paises'>,
  pais: string,
  estado: ConAduanas,
  x: Como & Pick<Aduanas, 'contrabando' | 'espera'>,
  pasa = loQuePasa(partida, pais),
): LoDeLaAduana {
  const { en2010 } = estado.comercio.aduanas;
  const vale = valeLoQuePasa(estado, pasa);
  const mas = (foco: Foco): number => x.contrabando * pesa(x.foco, foco) - en2010.contrabando;
  const horas = x.espera - en2010.espera;
  const sectores: LoDeLaAduana['sectores'] = {};
  for (const [rama, n] of Object.entries(D.sectores) as [Rama, number][]) {
    const cambia = tres(-n * pasa * mas('copias'));
    if (cambia) sectores[rama] = entre(cambia, -0.08, 0.08);
  }
  return {
    ...{ contrabando: x.contrabando, espera: x.espera, pasa },
    // (El tabaco y el alcohol pagan mucho más que lo demás.)
    pierde:
      (C.especiales * vale * x.contrabando * pesa(x.foco, 'tabaco') * seDejaDeCobrar(estado)) / 100,
    cuesta:
      vale *
      (N.cuesta[x.nivel]! +
        (x.modernas ? (x.modernas.lista ? M.cadaAnio : (12 * M.cuesta) / M.meses) : 0)),
    vende: entre(-D.vende * horas * (0.4 + 0.6 * pasa), -0.08, 0.02),
    precios: entre(D.precios * horas * pasa, -0.005, 0.02),
    popularidad: tres(-D.popularidad * mas('drogas')),
    sectores,
  };
}

/** Pone las aduanas al país del jugador (partidas nuevas y de versiones anteriores). */
export function ponerAduanas(partida: Pick<Partida, 'paises' | 'jugador'>): void {
  const estado = partida.paises[partida.jugador.paisId];
  if (!conComercio(estado) || !estado.presupuesto || estado.comercio.aduanas) return;
  const arancel = tres(arancelMedio(estado));
  const van = haciaDondeVan(estado, { nivel: 1 }, arancel);
  estado.comercio.aduanas = { nivel: 1, en2010: { arancel, ...van }, ...van };
}

// ── Cada mes ──

export function mesDeAduanas(
  partida: Partida,
  pais: string,
  estado: ConAduanas,
  fecha: string,
): void {
  const x = estado.comercio.aduanas;
  if (x.cambia) {
    x.cambia = x.cambia.filter((c) => c.hasta > fecha);
    if (!x.cambia.length) delete x.cambia;
  }
  const van = haciaDondeVan(estado, x, x.en2010.arancel);
  const andar = (de: number, a: number, meses: number): number =>
    Math.abs(a - de) < 0.01 ? a : tres(de + (a - de) / meses);
  x.contrabando = andar(x.contrabando, van.contrabando, C.meses);
  x.espera = andar(x.espera, van.espera, 2);
  notarLaAduana(partida, pais, estado);
}
/** Lo apunta en la economía: solo lo que ha cambiado. */
export function notarLaAduana(partida: Partida, pais: string, estado: ConAduanas): void {
  const { economia, comercio } = estado;
  const x = comercio.aduanas;
  const son = loQueSupone(partida, pais, estado, x);
  const de2010 = loQueSupone(partida, pais, estado, { nivel: 1, ...x.en2010 }, son.pasa);
  const pon = (que: 'vende' | 'precios' | 'paga', n: number): void => {
    if (n) x[que] = n;
    else delete x[que];
  };
  pon('vende', Math.round(1e5 * son.vende) / 1e5);
  const precios = Math.round(1e5 * son.precios) / 1e5;
  if (precios !== (x.precios ?? 0))
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) + precios - (x.precios ?? 0);
  pon('precios', precios);
  // (Lo que opina la población cambia a saltos, no cada mes.)
  const opinan = Math.abs(son.popularidad) < 0.05 ? 0 : son.popularidad;
  const antes = x.nota ?? 0;
  if (Math.abs(opinan - antes) >= D.pasoPopularidad * D.popularidad || (!opinan && antes)) {
    cambiarPopularidad(estado, 'aduanas', opinan - antes);
    if (opinan) x.nota = opinan;
    else delete x.nota;
  }
  if (Object.keys(son.sectores).length) x.sectores = son.sectores;
  else delete x.sectores;
  // (Lo que se cobra de más, o de menos, que en 2010 y lo que cuesta el control.)
  const paga = Math.round(son.cuesta + son.pierde - de2010.pierde);
  pon('paga', Math.abs(paga) < 1e4 ? 0 : paga);
}

// ── Decidir ──

/** Desde cuándo se puede cambiar otra vez el control, si aún no se puede. */
export function esperaDelControl({ comercio }: ConComercio, fecha: string): string | null {
  const desde = comercio.aduanas?.desde && sumarMeses(comercio.aduanas.desde, config.cada);
  return desde && desde > fecha ? desde : null;
}
/** Cómo quedará la aduana con otro plan, cuando se note del todo. */
export function preverAduanas(
  partida: Pick<Partida, 'paises'>,
  pais: string,
  plan: PlanAduanas,
  { modernas }: { modernas?: true } = {},
): LoDeLaAduana | null {
  const estado = partida.paises[pais];
  if (!conAduanas(estado)) return null;
  const { modernas: suyas, cambia, en2010 } = estado.comercio.aduanas;
  const con = modernas ? { hasta: '', lista: true as const } : suyas;
  const x: Como = { ...plan, ...(con ? { modernas: con } : {}), ...(cambia ? { cambia } : {}) };
  return loQueSupone(partida, pais, estado, {
    ...x,
    ...haciaDondeVan(estado, x, en2010.arancel),
  });
}
/** Lo que cuesta poner escáneres y programas nuevos (dólares de 2010, en total). */
export const cuestaModernizar = (
  partida: Pick<Partida, 'paises'>,
  pais: string,
  estado: ConComercio,
): number => M.cuesta * valeLoQuePasa(estado, loQuePasa(partida, pais));
export const MESES_MODERNIZAR = M.meses;
export const planDe = ({ nivel, foco, rapida }: PlanAduanas): PlanAduanas => ({
  nivel,
  ...(foco ? { foco } : {}),
  ...(rapida ? { rapida } : {}),
});
export const mismoPlan = (a: PlanAduanas, b: PlanAduanas): boolean =>
  a.nivel === b.nivel && a.foco === b.foco && !!a.rapida === !!b.rapida;

export interface PrevisionAduana {
  popularidad: number;
  /** La probabilidad de que salga bien, y lo que pasa si no. */
  sale?: number;
  siNo?: number;
  imagenSiNo?: number;
  /** Lo que cambian un tiempo el contrabando y la espera (tanto por uno). */
  contrabando?: { cambia: number; meses: number };
  espera?: { cambia: number; meses: number };
}
const unTiempo = ([n, meses]: number[]): { cambia: number; meses: number } => ({
  cambia: n! - 1,
  meses: meses!,
});
export function preverSalidaAduana(
  { modernas }: Pick<Aduanas, 'modernas'>,
  salida: SalidaAduana,
): PrevisionAduana {
  switch (salida) {
    case 'prensa':
      return { popularidad: A.prensa.popularidad };
    case 'pista':
      return {
        popularidad: A.pista.bien.popularidad,
        sale: A.pista.sale + (modernas?.lista ? A.pista.modernas : 0),
        siNo: A.pista.mal.popularidad,
        contrabando: unTiempo(A.pista.bien.contrabando),
      };
    case 'investigar':
      return {
        popularidad: A.investigar.popularidad,
        contrabando: unTiempo(A.investigar.contrabando),
      };
    case 'relevar':
      return {
        popularidad: A.relevar.popularidad,
        contrabando: unTiempo(A.relevar.contrabando),
        espera: unTiempo(A.relevar.espera),
      };
    case 'callar':
      return {
        popularidad: 0,
        sale: A.callar.sale,
        siNo: A.callar.mal.popularidad,
        imagenSiNo: A.callar.mal.imagen[0]!,
        contrabando: unTiempo(A.callar.contrabando),
      };
  }
}
/** La probabilidad de cada cosa este mes. */
export function riesgosDeAduana(estado: ConAduanas): { alijo: number; soborno: number } {
  const x = estado.comercio.aduanas;
  const { alijo, soborno } = S;
  return {
    alijo: Math.min(
      alijo.maximo,
      alijo.mes *
        alijo.nivel[x.nivel]! *
        (x.contrabando / 3) *
        (x.foco === 'drogas' ? alijo.focoDrogas : 1),
    ),
    soborno:
      soborno.mes *
      soborno.nivel[x.nivel]! *
      (1 + soborno.porCalidad * (100 - calidadDe(estado))) *
      (x.modernas?.lista ? soborno.modernas : 1),
  };
}
