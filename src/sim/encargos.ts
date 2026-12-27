/**
 * Los grandes encargos de otros países (0.60.2): uno pide un tren, un metro, una presa o unos barcos, y se presentan las empresas
 * de varios países. Gana quien más puntos tiene: lo que saben hacer, cómo se llevan los dos países, el precio y lo que ayuda
 * cada Gobierno. Después hay que cumplir: son años de obra, con problemas que decidir.
 *
 * Aquí, lo que hay y lo que se prevé; lo que se decide y lo que pasa, en decidir-encargos.ts. Motor puro, sin interfaz; los
 * parámetros, en config/encargos.json.
 */
import { conComercio, kilometros, type ConComercio } from './comercio';
import config from './config/encargos.json';
import { riesgoDeImpago } from './deuda-ajena';
import { conEmpresas, type Empresa } from './empresas';
import { mapaDe } from './libre-comercio';
import { apuroDe } from './pagos-contratos';
import type { Partida } from './partida';
import { conRamas, sitioDeRama, valoresDe2010, valoresDeRamas, type Rama } from './ramas';
import { relacionEntre } from './relaciones';
import { loQueAyuda } from './secretos';

const { puntos: P, puede: U, credito: K, obra: O } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export type TipoEncargo = keyof typeof config.tipos;
export const TIPOS_ENCARGO = Object.keys(config.tipos) as TipoEncargo[];
interface Ficha {
  rama: Rama;
  vale: readonly number[];
  anios: number;
  grande?: boolean;
  saben: Record<string, number>;
  piden: string[];
}
export const FICHAS_ENCARGO = Object.fromEntries(
  TIPOS_ENCARGO.map((tipo): [TipoEncargo, Ficha] => {
    const f = config.tipos[tipo] as { saben: string; piden: string } & Omit<
      Ficha,
      'saben' | 'piden'
    >;
    const saben = f.saben.split(' ').map((x) => [x.slice(0, 3), Number(x.slice(3))] as const);
    return [tipo, { ...f, saben: Object.fromEntries(saben), piden: f.piden.split(' ') }];
  }),
) as Record<TipoEncargo, Ficha>;

/** Lo que ayuda el Gobierno a sus empresas para ganarlo. */
export const PARTES_DEL_CREDITO = [0, 0.5, 0.85] as const;
export type ParteCredito = (typeof PARTES_DEL_CREDITO)[number];
export interface Apoyo {
  /** Lo que se rebaja el precio: lo paga el Estado (tanto por uno). */
  rebaja: number;
  /** La parte de lo que vale que presta el Estado a quien compra. */
  credito: ParteCredito;
  /** Se enseña a quien compra cómo se hace. */
  tecnologia?: boolean;
  /** Se ha ido a presentar la oferta. */
  delegacion?: boolean;
}
export const SIN_APOYO: Apoyo = { rebaja: 0, credito: 0 };
export const REBAJA_MAXIMA = config.rebajaMaxima;
/** Todo lo que puede hacer el Gobierno por ganarlo. */
export const TODA_LA_AYUDA: Apoyo = {
  ...{ rebaja: REBAJA_MAXIMA, credito: 0.85 },
  ...{ tecnologia: true, delegacion: true },
};
export interface Encargo {
  id: string;
  tipo: TipoEncargo;
  /** Quién lo pide. */
  de: string;
  /** Lo que vale (dólares de 2010) y los años que se tarda. */
  vale: number;
  anios: number;
  /** El día en que se decide. */
  hasta: string;
  /** Los demás que se presentan, y los puntos que les suma su Gobierno. */
  rivales: { pais: string; ayuda: number }[];
  apoyo?: Apoyo;
}
export const PROBLEMAS = config.problemas.tipos as readonly ProblemaObra['que'][];
export interface ProblemaObra {
  que: 'coste' | 'suelo' | 'accidente' | 'politica' | 'materiales';
  hasta: string;
  /** Lo que cuesta arreglarlo (dólares de 2010) y los meses que se retrasa si no se paga. */
  cuesta: number;
  meses: number;
}
export type SalidaObra = 'pagar' | 'empresa' | 'negociar';
export const SALIDAS_OBRA: readonly SalidaObra[] = ['pagar', 'empresa', 'negociar'];
/** Un encargo ganado: la obra, y después lo que se cobra por mantenerlo y lo que devuelven. */
export interface ObraFuera extends Pick<Encargo, 'id' | 'tipo' | 'de' | 'vale' | 'anios'> {
  apoyo: Apoyo;
  /** La empresa que lo hace, si hay una grande del sector. */
  empresa?: string;
  desde: string;
  /** Cuándo se espera acabar, y cuándo se acabó. */
  acaba: string;
  hecho?: string;
  /** Los meses de retraso, los problemas que ha habido y el que hay por decidir. */
  retraso?: number;
  problemas?: number;
  problema?: ProblemaObra;
  /** Lo que ha puesto el Estado para acabarlo, además de lo que rebajó (dólares corrientes). */
  puesto?: number;
  /** Lo que falta por devolver al Estado (dólares corrientes) y el interés. */
  debe?: number;
  interes?: number;
}
/** Lo que guarda un país de sus encargos (en `comercio`). */
export interface EncargosPais {
  abiertos?: Encargo[];
  obras?: ObraFuera[];
  /** Cómo se han cumplido (−1 a 1). */
  fama?: number;
  /** Lo que han aprendido otros países de las empresas de este: «tren-MAR». */
  aprenden?: Record<string, number>;
  acabadas?: number;
}
export const encargosDe = ({ comercio }: Pick<ConComercio, 'comercio'>): EncargosPais =>
  comercio.encargos ?? {};

const PARECIDOS = config.parecidos as Partial<Record<Rama, Rama[]>>;
/** La mayor empresa del país en un sector o, si no hay, en uno que se le parezca. */
export function empresaPara(partida: Partida, pais: string, rama: Rama): Empresa | undefined {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado)) return undefined;
  const { crisis, lista } = estado.empresas;
  for (const una of [rama, ...(PARECIDOS[rama] ?? [])]) {
    const suyas = lista
      .filter((e) => e.rama === una && e.id !== crisis?.id)
      .sort((a, b) => b.parte * b.tam - a.parte * a.tam);
    if (suyas[0]) return suyas[0];
  }
  return undefined;
}
/** Lo buenas que son las empresas de un país haciendo algo (0 a 10); 0, si no lo hacen. */
export function loQueSabe(partida: Partida, pais: string, tipo: TipoEncargo): number {
  const { rama, saben, grande } = FICHAS_ENCARGO[tipo];
  const estado = partida.paises[pais];
  if (!conRamas(estado)) return 0;
  const yo = partida.paises[partida.jugador.paisId];
  const aprendido = conComercio(yo) ? (encargosDe(yo).aprenden?.[`${tipo}-${pais}`] ?? 0) : 0;
  const i = sitioDeRama(rama);
  const hoy = valoresDeRamas(pais, estado)[i]!;
  const crece =
    U.crece * Math.log(Math.max(0.05, hoy / Math.max(1, valoresDe2010(pais, estado)[i]!)));
  const [base, porDiez, maximo] = U.sector as [number, number, number];
  const porTamano = grande
    ? Math.min(maximo, base + porDiez * Math.log10(Math.max(0.01, hoy / 1e9)))
    : 0;
  const nota = Math.max(saben[pais] ?? 0, porTamano, aprendido);
  if (!nota) return 0;
  const sin = empresaPara(partida, pais, rama) ? 0 : U.sinEmpresa;
  return entre(nota + crece - sin, 0, 10);
}
export const sePuedePresentar = (partida: Partida, pais: string, tipo: TipoEncargo): boolean =>
  loQueSabe(partida, pais, tipo) >= U.minimo;

export const PUNTOS_ENCARGO = [
  'sabe',
  'relacion',
  'lejos',
  'rebaja',
  'credito',
  'tecnologia',
  'delegacion',
  'fama',
  'tratado',
  'secretos',
] as const;
export type PuntoEncargo = (typeof PUNTOS_ENCARGO)[number];
/** De dónde salen los puntos de un país en un encargo. */
export function puntosDe(
  partida: Partida,
  pais: string,
  { tipo, de }: Pick<Encargo, 'tipo' | 'de'>,
  apoyo: Apoyo = SIN_APOYO,
): Record<PuntoEncargo, number> {
  const estado = partida.paises[pais];
  const presta = P.credito[String(apoyo.credito) as keyof typeof P.credito];
  return {
    sabe: P.sabe * loQueSabe(partida, pais, tipo),
    relacion: P.relacion * relacionEntre(partida, pais, de),
    lejos: -P.lejos * Math.log2(Math.max(500, kilometros(pais, de)) / P.cerca),
    rebaja: 100 * P.rebaja * apoyo.rebaja,
    credito: presta * (1 + P.apuro * apuroDe(partida, de)),
    tecnologia: apoyo.tecnologia ? P.tecnologia : 0,
    delegacion: apoyo.delegacion ? P.delegacion : 0,
    fama: P.fama * (conComercio(estado) ? (encargosDe(estado).fama ?? 0) : 0),
    tratado: mapaDe(partida).entre(pais, de).industria > 0.5 ? P.tratado : 0,
    secretos: loQueAyuda(partida, pais, de, 'contrato'),
  };
}
const suma = (p: Record<PuntoEncargo, number>): number =>
  PUNTOS_ENCARGO.reduce((n, i) => n + p[i], 0);
/** La probabilidad que tiene cada uno de los que se presentan, de más a menos. */
export function quienGanaria(
  partida: Partida,
  pais: string,
  encargo: Encargo,
  apoyo: Apoyo | undefined = encargo.apoyo,
): { pais: string; puntos: number; gana: number }[] {
  const suyos = [
    { pais, puntos: suma(puntosDe(partida, pais, encargo, apoyo)) },
    ...encargo.rivales
      .filter((r) => partida.paises[r.pais] && r.pais !== pais)
      .map((r) => ({
        pais: r.pais,
        puntos: suma(puntosDe(partida, r.pais, encargo)) + r.ayuda,
      })),
  ];
  const mejor = Math.max(...suyos.map((x) => x.puntos));
  const pesos = suyos.map((x) => Math.exp((x.puntos - mejor) / P.reparte));
  const total = pesos.reduce((n, x) => n + x, 0);
  return suyos
    .map((x, i) => ({ ...x, gana: pesos[i]! / total }))
    .sort((a, b) => b.puntos - a.puntos);
}

export interface PrevisionEncargo {
  no: 'imposible' | 'embargo' | 'dinero' | null;
  /** La probabilidad de ganar, con esa ayuda y sin ninguna (0 a 1). */
  gana: number;
  sinAyuda: number;
  por: Record<PuntoEncargo, number>;
  /** Lo que se vende de más al año y los empleos, mientras dura (dólares corrientes). */
  ventas: number;
  empleos: number;
  /** Lo que cuesta al Estado la rebaja en total, ir a presentarla, y lo que presta (dólares corrientes). */
  rebaja: number;
  delegacion: number;
  presta: number;
  interes: number;
  /** La probabilidad de que no devuelva el préstamo. */
  riesgo: number;
  /** La de que haya algún problema en la obra. */
  problemas: number;
}
export const interesDelEstado = (partida: Partida, de: string): number => {
  const [base, parte, maximo] = K.interes as [number, number, number];
  const prima = partida.paises[de]?.mercado?.prima ?? 0;
  return Number(Math.min(maximo, base + (parte * prima) / 100).toFixed(4));
};
/** La probabilidad de que este mes haya un problema en una obra. */
export function riesgoDeProblema(
  partida: Partida,
  pais: string,
  { tipo, de }: Pick<Encargo, 'tipo' | 'de'>,
): number {
  const [base, porNota, revuelto] = config.problemas.mes as [number, number, number];
  const gusta = partida.paises[de]?.popularidad ?? 50;
  return (
    base +
    porNota * Math.max(0, 10 - loQueSabe(partida, pais, tipo)) +
    revuelto * entre((45 - gusta) / 30, 0, 1)
  );
}
export function preverEncargo(
  partida: Partida,
  pais: string,
  encargo: Encargo,
  apoyo: Apoyo = encargo.apoyo ?? SIN_APOYO,
): PrevisionEncargo {
  const { tipo, de, vale, anios } = encargo;
  const estado = partida.paises[pais];
  const por = puntosDe(partida, pais, encargo, apoyo);
  const gana = (con: Apoyo): number =>
    quienGanaria(partida, pais, encargo, con).find((x) => x.pais === pais)!.gana;
  const nivel = estado?.economia?.nivelPrecios ?? 1;
  const nuevas = (O.nuevo * vale) / anios;
  const falla = riesgoDeImpago(partida.paises[de]?.mercado?.prima ?? 0);
  const paga =
    encargo.apoyo?.delegacion || !apoyo.delegacion ? 0 : config.delegacion.cuesta * nivel;
  const no = ((): PrevisionEncargo['no'] => {
    if (!conComercio(estado) || !sePuedePresentar(partida, pais, tipo)) return 'imposible';
    if (!(apoyo.rebaja >= 0 && apoyo.rebaja <= REBAJA_MAXIMA + 1e-9)) return 'imposible';
    if (!PARTES_DEL_CREDITO.includes(apoyo.credito)) return 'imposible';
    if (mapaDe(partida).entre(pais, de).embargo) return 'embargo';
    return paga && estado.tesoreria < paga ? 'dinero' : null;
  })();
  return {
    no,
    gana: gana(apoyo),
    sinAyuda: gana(SIN_APOYO),
    por,
    ventas: nuevas * nivel,
    empleos: empleosPor(partida, pais, FICHAS_ENCARGO[tipo].rama, nuevas),
    rebaja: vale * apoyo.rebaja * nivel,
    delegacion: paga,
    presta: vale * apoyo.credito * nivel,
    interes: apoyo.credito ? interesDelEstado(partida, de) : 0,
    riesgo: apoyo.credito ? 1 - (1 - falla) ** (anios + K.anios / 2) : 0,
    problemas: 1 - (1 - riesgoDeProblema(partida, pais, encargo)) ** (12 * anios),
  };
}
/** Los empleos que da vender algo más de un sector: los que tiene ya por cada dólar. */
function empleosPor(partida: Partida, pais: string, rama: Rama, vende: number): number {
  const estado = partida.paises[pais];
  if (!conRamas(estado)) return 0;
  const valores = valoresDeRamas(pais, estado);
  const { paro } = estado.economia;
  const porDolar = (estado.presupuesto.activos * (1 - paro)) / Math.max(1, estado.economia.pib);
  // (Los sectores que rinden más dan menos empleos por lo mismo.)
  const rinde = valores[sitioDeRama(rama)]! > 0 ? 0.8 : 0;
  return Math.round(vende * porDolar * rinde);
}
/** Cuánto lleva hecho una obra (0 a 1). */
export function loHecho(
  { desde, acaba, hecho }: Pick<ObraFuera, 'desde' | 'acaba' | 'hecho'>,
  hoy: string,
): number {
  if (hecho) return 1;
  const [a, b, x] = [desde, acaba, hoy].map(Date.parse) as [number, number, number];
  return entre((x - a) / Math.max(1, b - a), 0, 1);
}
/** Lo que paga el Estado al año por las rebajas de las obras en marcha (dólares de 2010). */
export const loQuePoneElEstado = (estado: Pick<ConComercio, 'comercio'>): number =>
  (estado.comercio.encargos?.obras ?? []).reduce(
    (n, { hecho, apoyo, vale, anios, retraso = 0 }) =>
      n + (hecho ? 0 : (apoyo.rebaja * vale) / (anios + retraso / 12)),
    0,
  );
/** Lo que venden de más las obras de un país a cada cliente (dólares de 2010 al año), y de qué sector. */
export function loQueVendenLasObras(
  estado: Pick<ConComercio, 'comercio'>,
): { a: string; rama: Rama; vale: number }[] {
  return (estado.comercio.encargos?.obras ?? []).map(
    ({ de, tipo, vale, anios, hecho, retraso = 0 }) => ({
      a: de,
      rama: FICHAS_ENCARGO[tipo].rama,
      // (Con retraso, lo mismo tarda más en cobrarse.)
      vale: hecho ? O.mantiene[0]! * vale : (O.nuevo * vale) / (anios + retraso / 12),
    }),
  );
}
