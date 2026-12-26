/**
 * Las rutas comerciales por mar (mejora del comercio): por dónde va lo que cada país vende y compra, y qué pasa si un canal o un
 * estrecho es peligroso o se corta. Un accidente, una sequía, una revuelta en el país dueño, los piratas o la amenaza de quien
 * manda en la orilla encarecen el viaje o lo paran; cada país decide si sus barcos siguen, dan un rodeo o van protegidos.
 *
 * Todo el mundo da el rodeo que puede: lo que no tiene otra salida (el petróleo del golfo Pérsico) falta en todo el mundo. A quien
 * tiene un canal le llega dinero por cada barco: puede cambiar el peaje y ampliarlo. Motor puro, sin interfaz; los puntos, los
 * tramos y los parámetros, en config/rutas.json.
 */
import type { Azar } from './azar';
import { conComercio, parteDe, provee, vendiaEn2010, type ConComercio } from './comercio';
import config from './config/rutas.json';
import vecinosDe from './config/vecinos.json';
import { sumarDias, sumarMeses } from './efectos';
import type { Partida } from './partida';

const { pasos: P, peligro: R, tension: T, conflicto: K, sequia: Q, efectos: E, peajes: J } = config;

export const PASOS = [
  'suez',
  'panama',
  'ormuz',
  'mandeb',
  'malaca',
  'gibraltar',
  'bosforo',
  'daneses',
] as const;
export type Paso = (typeof PASOS)[number];
export const CANALES = ['suez', 'panama'] as const;
export type CanalConPeaje = (typeof CANALES)[number];
export type Punto = keyof typeof config.puntos;
export type CausaDeCorte = 'accidente' | 'sequia' | 'conflicto' | 'tension';
export const PEAJES = [-1, 0, 1, 2] as const;
export type Peaje = (typeof PEAJES)[number];

export interface Corte {
  paso: Paso;
  por: CausaDeCorte;
  /** La parte que no pasa (0 a 1). */
  cuanto: number;
  desde: string;
  hasta: string;
  /** Los países que han ayudado a abrirlo. */
  ayudan?: string[];
}
export interface Canal {
  peaje: Peaje;
  /** Desde cuándo está ese peaje. */
  desde?: string;
  /** Los barcos que pasan frente a 2010, y lo que se cobra al año (dólares de 2010). */
  pasan: number;
  cobra: number;
  /** Lo que se ha ampliado (tanto por uno) y la obra en marcha. */
  ancho?: number;
  obra?: { hasta: string; pagada?: true };
}
export interface Rutas {
  /** El peligro de cada paso (0 a 1); los que no salen no tienen. */
  peligro: Partial<Record<Paso, number>>;
  /** Los que lo han subido por una amenaza, y hasta cuándo. */
  amenaza?: { paso: Paso; hasta: string };
  /** Los países que mandan barcos de guerra a proteger cada paso. */
  protegen: Partial<Record<Paso, string[]>>;
  cortes: Corte[];
  canales: Record<CanalConPeaje, Canal>;
  /** La parte de lo que vende cada país que este mes no tiene salida (solo los que pasa del 1 %). */
  atrapados?: Record<string, number>;
  /** Y la de su petróleo y su gas. */
  crudo?: Record<string, number>;
}
/** Lo que decide un país sobre sus barcos en un paso con problemas. */
export type Rumbo = 'seguir' | 'rodeo';
/** Lo que nota un país por las rutas (en su comercio). */
export interface RutasPais {
  rumbo?: Partial<Record<Paso, Rumbo>>;
  /** Lo que vende de menos (logaritmo) y lo que le suben los precios. */
  vende?: number;
  cesta?: number;
  /** Lo que gana el Estado al año por su canal, menos lo que paga por proteger los barcos y por las obras (dólares de 2010). */
  paga?: number;
}

// ── Los caminos ──

const PUNTOS = config.puntos as unknown as Record<Punto, [lon: number, lat: number]>;
export const puntoDe = (x: Punto): readonly [lon: number, lat: number] => PUNTOS[x];
const rad = (g: number): number => (g * Math.PI) / 180;
function kilometros(a: Punto, b: Punto): number {
  const [x, y] = PUNTOS[a];
  const [u, v] = PUNTOS[b];
  const h =
    Math.sin(rad(v - y) / 2) ** 2 +
    Math.cos(rad(y)) * Math.cos(rad(v)) * Math.sin(rad(u - x) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}
const NOMBRES = Object.keys(PUNTOS) as Punto[];
const TRAMOS = new Map<Punto, Map<Punto, number>>(NOMBRES.map((x) => [x, new Map()]));
for (const tramo of config.tramos) {
  const suyos = tramo.split(' ') as Punto[];
  for (let i = 1; i < suyos.length; i++) {
    const [a, b] = [suyos[i - 1]!, suyos[i]!];
    const n = kilometros(a, b);
    TRAMOS.get(a)!.set(b, n);
    TRAMOS.get(b)!.set(a, n);
  }
}
const PUERTOS: Record<string, Punto[]> = {};
for (const [punto, paises] of Object.entries(config.puertos)) {
  for (const pais of paises.split(' ')) (PUERTOS[pais] ??= []).push(punto as Punto);
}
export const puertosDe = (pais: string): readonly Punto[] => PUERTOS[pais] ?? [];

interface Desde {
  km: Partial<Record<Punto, number>>;
  antes: Partial<Record<Punto, Punto>>;
}
const calculados = new Map<string, Desde>();
/** Los caminos más cortos desde un punto a todos los demás, sin pasar por el que está cerrado. */
function caminosDesde(origen: Punto, sin?: Paso): Desde {
  const clave = `${origen}-${sin ?? ''}`;
  const hecho = calculados.get(clave);
  if (hecho) return hecho;
  const km: Desde['km'] = { [origen]: 0 };
  const antes: Desde['antes'] = {};
  const quedan = new Set<Punto>(NOMBRES);
  if (sin) quedan.delete(sin);
  for (;;) {
    let cerca: Punto | undefined;
    for (const x of quedan) {
      if (km[x] !== undefined && (cerca === undefined || km[x] < km[cerca]!)) cerca = x;
    }
    if (cerca === undefined) break;
    quedan.delete(cerca);
    for (const [x, n] of TRAMOS.get(cerca)!) {
      const va = km[cerca]! + n;
      if (quedan.has(x) && va < (km[x] ?? Infinity)) {
        km[x] = va;
        antes[x] = cerca;
      }
    }
  }
  const d = { km, antes };
  calculados.set(clave, d);
  return d;
}
export interface Camino {
  km: number;
  puntos: Punto[];
}
/** El camino más corto por mar entre dos países, o null si no hay. */
export function caminoEntre(a: string, b: string, sin?: Paso): Camino | null {
  let mejor: { km: number; de: Punto; a: Punto } | null = null;
  for (const de of puertosDe(a)) {
    const { km } = caminosDesde(de, sin);
    for (const x of puertosDe(b)) {
      const n = km[x];
      if (n !== undefined && (!mejor || n < mejor.km)) mejor = { km: n, de, a: x };
    }
  }
  if (!mejor) return null;
  const { antes } = caminosDesde(mejor.de, sin);
  const puntos: Punto[] = [mejor.a];
  while (puntos[0] !== mejor.de) puntos.unshift(antes[puntos[0]!]!);
  return { km: mejor.km, puntos };
}
const VECINOS = vecinosDe as unknown as Record<string, string>;
const vecinos: Record<string, Set<string>> = {};
const susVecinos = (pais: string): Set<string> =>
  (vecinos[pais] ??= new Set((VECINOS[pais] ?? '').split(' ').filter(Boolean)));
/** La parte de lo que se venden dos países que va por mar. */
export function porMar(a: string, b: string): number {
  const [juntos, cerca, lejos] = config.porMar as [number, number, number];
  if (susVecinos(a).has(b)) return juntos;
  return [...susVecinos(a)].some((x) => susVecinos(b).has(x)) ? cerca : lejos;
}

/** Lo que pasa por un sitio de todo lo que vende y compra un país (tanto por uno). */
export interface LoQuePasa {
  vende: number;
  compra: number;
  /** Lo que se alarga el viaje si se da el rodeo (0,35: un 35 % más). */
  rodeo: number;
  /** De eso, la parte que no tiene otro camino. */
  sinSalida: number;
}
const pasan: Record<string, Partial<Record<Paso, LoQuePasa>>> = {};
/** Los pasos que usa un país, con lo que va por cada uno (según con quién comerciaba en 2010). */
export function porDondePasa(pais: string): Partial<Record<Paso, LoQuePasa>> {
  const hecho = pasan[pais];
  if (hecho) return hecho;
  const suyos: Partial<Record<Paso, LoQuePasa & { rodean: number }>> = {};
  const compras: [string, number][] = provee(pais).map((x) => [
    x,
    (vendiaEn2010(x) * parteDe(x, pais)) / 100,
  ]);
  const todas = Math.max(
    1,
    compras.reduce((n, [, x]) => n + x, 0),
  );
  const pon = (otro: string, que: 'vende' | 'compra', parte: number): void => {
    const camino = caminoEntre(pais, otro);
    const va = parte * porMar(pais, otro);
    if (!camino || va < 1e-5) return;
    for (const paso of PASOS) {
      if (!camino.puntos.includes(paso)) continue;
      const x = (suyos[paso] ??= { vende: 0, compra: 0, rodeo: 0, sinSalida: 0, rodean: 0 });
      x[que] += va;
      const otroCamino = caminoEntre(pais, otro, paso);
      if (!otroCamino) x.sinSalida += va;
      else {
        x.rodean += va;
        x.rodeo += (va * (otroCamino.km - camino.km)) / Math.max(1500, camino.km);
      }
    }
  };
  for (const otro of clientesDe(pais)) pon(otro, 'vende', parteDe(pais, otro) / 100);
  for (const [otro, n] of compras) pon(otro, 'compra', n / todas);
  return (pasan[pais] = Object.fromEntries(
    Object.entries(suyos).map(([paso, { vende, compra, rodeo, sinSalida, rodean }]) => [
      paso,
      {
        vende,
        compra,
        rodeo: rodeo / Math.max(1e-9, rodean),
        sinSalida: sinSalida / Math.max(1e-9, rodean + sinSalida),
      },
    ]),
  ));
}
/** A quién le vende: los de su lista y los que más compran en el mundo. */
const clientesDe = (pais: string): string[] =>
  Object.keys(PUERTOS).filter((x) => x !== pais && parteDe(pais, x) > 0.05);

// ── Al empezar ──

const listaDe = (x: string | undefined): string[] => (x ? x.split(' ') : []);
const baseDe = (paso: Paso, fecha: string): number => {
  const b = (R.base as Partial<Record<Paso, number[]>>)[paso];
  if (!b) return 0;
  const [era, acaba, meses] = b as [number, number, number];
  const van = (Date.parse(fecha) - Date.parse('2010-01-01')) / (30.44 * 864e5);
  return acaba + (era - acaba) * 0.5 ** (Math.max(0, van) / meses);
};
const conEscolta = (base: number, cuantos: number): number => base / (1 + R.escolta * cuantos);
/** Pone las rutas a las partidas que no las tienen. */
export function ponerRutas(partida: Pick<Partida, 'rutas' | 'paises' | 'fecha'>): void {
  if (partida.rutas || !Object.values(partida.paises).some(conComercio)) return;
  const protegen: Rutas['protegen'] = {};
  const peligro: Rutas['peligro'] = {};
  for (const paso of Object.keys(R.base) as Paso[]) {
    const suyos = listaDe((R.empiezan as Partial<Record<Paso, string>>)[paso]).filter(
      (x) => partida.paises[x],
    );
    if (suyos.length) protegen[paso] = suyos;
    peligro[paso] = redondo(conEscolta(baseDe(paso, partida.fecha), suyos.length));
  }
  partida.rutas = {
    peligro,
    protegen,
    cortes: [],
    canales: {
      suez: { peaje: 0, pasan: 1, cobra: P.suez.cobra },
      // (Las obras de Panamá empezaron en 2007 y ya tenían su dinero.)
      panama: {
        peaje: 0,
        pasan: 1,
        cobra: P.panama.cobra,
        obra: { hasta: P.panama.enMarcha, pagada: true },
      },
    },
  };
}
const redondo = (n: number, d = 4): number => Number(n.toFixed(d));
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

// ── Cómo está cada paso ──

export const duenosDe = (paso: Paso): readonly string[] => P[paso].dueno;
export const canalDe = (pais: string): CanalConPeaje | undefined =>
  CANALES.find((x) => duenosDe(x)[0] === pais);
export const corteDe = (partida: Pick<Partida, 'rutas' | 'fecha'>, paso: Paso): Corte | undefined =>
  partida.rutas?.cortes.find(
    (c) => c.paso === paso && c.desde <= partida.fecha && c.hasta > partida.fecha,
  );
export const peligroDe = (partida: Pick<Partida, 'rutas'>, paso: Paso): number =>
  partida.rutas?.peligro[paso] ?? 0;
export type EstadoDelPaso = 'abierto' | 'peligroso' | 'cortado';
export function estadoDe(partida: Pick<Partida, 'rutas' | 'fecha'>, paso: Paso): EstadoDelPaso {
  if (corteDe(partida, paso)) return 'cortado';
  return peligroDe(partida, paso) > R.nota ? 'peligroso' : 'abierto';
}
const diasEntre = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / 864e5;
export const protege = (partida: Pick<Partida, 'rutas'>, pais: string, paso: Paso): boolean =>
  partida.rutas?.protegen[paso]?.includes(pais) ?? false;

/** Lo que cuesta un rumbo: lo que se encarece lo que pasa por ahí y la parte que no llega (tanto por uno). */
export interface Cuenta {
  encarece: number;
  falta: number;
}
/** Lo que nota un país en un paso, con un rumbo, si está cortado (la parte del tiempo y del sitio) y con ese peligro. */
function cuentaDe(x: LoQuePasa, rumbo: Rumbo, corte: number, peligro: number): Cuenta {
  const rodeo = E.flete * x.rodeo;
  if (rumbo === 'rodeo') {
    // (Lo que no tiene otro camino espera igual.)
    const espera = x.sinSalida * corte * (1 - E.recupera);
    return { encarece: (1 - x.sinSalida) * rodeo, falta: espera };
  }
  const espera = corte * (1 - E.recupera);
  return {
    encarece: (1 - corte) * E.seguro * peligro,
    falta: espera + (1 - corte) * E.roban * peligro,
  };
}
/** Lo que harían las empresas por su cuenta: rodear si el corte va para largo o si sale más barato. */
export function rumboNormal(partida: Partida, pais: string, paso: Paso): Rumbo {
  const x = porDondePasa(pais)[paso];
  if (!x) return 'seguir';
  const c = corteDe(partida, paso);
  if (c && c.cuanto > 0.3 && diasEntre(partida.fecha, c.hasta) >= E.rodean && x.sinSalida < 0.9)
    return 'rodeo';
  const peligro = peligroDe(partida, paso);
  if (peligro < 0.3) return 'seguir';
  const vale = (r: Rumbo): number => {
    const n = cuentaDe(x, r, 0, peligro);
    return n.encarece + n.falta;
  };
  return vale('rodeo') < vale('seguir') ? 'rodeo' : 'seguir';
}
export const rumboDe = (partida: Partida, pais: string, paso: Paso): Rumbo =>
  partida.paises[pais]?.comercio?.rutas?.rumbo?.[paso] ?? rumboNormal(partida, pais, paso);
/** El peligro que corren sus barcos: con los suyos de guerra cerca, menos. */
const suPeligro = (partida: Partida, pais: string, paso: Paso): number =>
  peligroDe(partida, paso) * (protege(partida, pais, paso) ? R.propia : 1);

// ── Lo que se ve antes de decidir ──

export interface PrevisionRumbo {
  rumbo: Rumbo;
  /** Dólares al mes (de 2010) que cuesta de más, y la parte que llega. */
  cuesta: number;
  llega: number;
}
export interface PrevisionPaso {
  paso: Paso;
  estado: EstadoDelPaso;
  corte?: Corte | undefined;
  peligro: number;
  /** De todo lo que vende y compra el país, la parte que pasa por ahí, y lo que vale al año. */
  parte: number;
  vale: number;
  pasa: LoQuePasa;
  rumbo: Rumbo;
  rumbos: PrevisionRumbo[];
  protege: boolean;
  /** El peligro si se protege (o si se deja de hacer). */
  peligroCon: number;
}
export function preverPaso(partida: Partida, pais: string, paso: Paso): PrevisionPaso | null {
  const estado = partida.paises[pais];
  const pasa = porDondePasa(pais)[paso] ?? { vende: 0, compra: 0, rodeo: 0, sinSalida: 0 };
  if (!conComercio(estado) || !partida.rutas) return null;
  const { pib, demanda } = estado.economia;
  const vende = pib * demanda.exportaciones;
  const compra = pib * demanda.importaciones;
  const vale = vende * pasa.vende + compra * pasa.compra;
  const corte = corteDe(partida, paso);
  const suyo = protege(partida, pais, paso);
  const cuantos = partida.rutas.protegen[paso]?.length ?? 0;
  const base = baseDe(paso, partida.fecha) + amenazaEn(partida, paso);
  return {
    ...{ paso, corte, pasa, vale },
    estado: estadoDe(partida, paso),
    peligro: peligroDe(partida, paso),
    parte: vale / Math.max(1, vende + compra),
    rumbo: rumboDe(partida, pais, paso),
    rumbos: (['seguir', 'rodeo'] as const).map((rumbo) => {
      const n = cuentaDe(pasa, rumbo, corte?.cuanto ?? 0, suPeligro(partida, pais, paso));
      return { rumbo, cuesta: (vale / 12) * n.encarece, llega: 1 - n.falta / (1 - E.recupera) };
    }),
    protege: suyo,
    peligroCon: entre(conEscolta(base, Math.max(0, cuantos + (suyo ? -1 : 1))), 0, 1),
  };
}
const amenazaEn = ({ rutas, fecha }: Pick<Partida, 'rutas' | 'fecha'>, paso: Paso): number =>
  rutas?.amenaza?.paso === paso && rutas.amenaza.hasta > fecha ? T.sube : 0;

export interface PrevisionPeaje {
  peaje: Peaje;
  /** Los barcos que pasarían (1: como ahora sin cambiarlo) y lo que se cobraría al año (dólares de 2010). */
  pasan: number;
  cobra: number;
}
/** Lo que se cobraría con cada peaje, cuando los barcos se acostumbren. */
export function preverPeajes(partida: Partida, canal: CanalConPeaje): PrevisionPeaje[] {
  const x = partida.rutas!.canales[canal];
  const hoy = J.pasan[x.peaje + 1]!;
  return PEAJES.map((peaje) => {
    const va = Math.min(sitioDe(x), haciaDonde(partida, canal) * J.pasan[peaje + 1]!);
    return {
      peaje,
      pasan: va / Math.max(0.01, Math.min(sitioDe(x), haciaDonde(partida, canal) * hoy)),
      cobra: P[canal].cobra * va * J.precio[peaje + 1]!,
    };
  });
}
/** Los barcos que caben frente a los de 2010: con las obras, más. */
const sitioDe = (x: Canal): number => J.sinSitio * (1 + (x.ancho ?? 0));
/** Los que querrían pasar con el peaje normal, por lo que se compra y se vende en el mundo y por el peligro que hay cerca. */
function haciaDonde(partida: Partida, canal: CanalConPeaje): number {
  let hoy = 0;
  let era = 0;
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const parte = porDondePasa(pais)[canal]?.compra;
    if (!parte || !conComercio(estado)) continue;
    hoy += parte * estado.economia.pib * estado.economia.demanda.importaciones;
    era += parte * estado.comercio.compraba;
  }
  const cerca = canal === 'suez' ? peligroDe(partida, 'mandeb') : 0;
  return (hoy / Math.max(1, era)) * (1 - 0.18 * Math.max(0, cerca - 0.4));
}

// ── Cada mes ──

/** La parte del último mes en la que un paso ha estado cortado (0 a 1). */
function cortadoEn(partida: Partida, paso: Paso): number {
  const { rutas, fecha } = partida;
  const antes = sumarMeses(fecha, -1);
  let dias = 0;
  for (const c of rutas!.cortes) {
    if (c.paso !== paso) continue;
    const desde = c.desde > antes ? c.desde : antes;
    const hasta = c.hasta < fecha ? c.hasta : fecha;
    if (hasta > desde) dias += c.cuanto * diasEntre(desde, hasta);
  }
  return entre(dias / diasEntre(antes, fecha), 0, 1);
}
/** Lo que nota cada país por los pasos con problemas: vende menos, y lo que compra es más caro o falta. */
export function notarRutas(partida: Partida): void {
  const { rutas } = partida;
  if (!rutas) return;
  const mal = PASOS.map((paso) => ({ paso, corte: cortadoEn(partida, paso) })).filter(
    ({ paso, corte }) => corte > 0.005 || peligroDe(partida, paso) > R.nota,
  );
  const atrapados: Record<string, number> = {};
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conComercio(estado)) continue;
    const { comercio: x, economia } = estado;
    let vende = 0;
    let cesta = 0;
    let sinSalir = 0;
    for (const { paso, corte } of mal) {
      const pasa = porDondePasa(pais)[paso];
      if (!pasa) continue;
      const n = cuentaDe(pasa, rumboDe(partida, pais, paso), corte, suPeligro(partida, pais, paso));
      vende -= pasa.vende * (E.nota * n.encarece + n.falta);
      cesta += pasa.compra * economia.demanda.importaciones * (n.encarece + E.falta * n.falta);
      sinSalir += pasa.vende * pasa.sinSalida * corte;
    }
    if (sinSalir > 0.01) atrapados[pais] = redondo(Math.min(0.95, sinSalir), 3);
    const antes = x.rutas?.cesta ?? 0;
    const sube = (Math.min(0.03, cesta) - antes) / E.meses;
    if (Math.abs(sube) > 1e-6)
      economia.preciosPendientes = (economia.preciosPendientes ?? 0) + sube;
    ponerLoSuyo(estado, {
      vende: redondo(Math.max(-0.4, vende), 5),
      cesta: Math.abs(antes + sube) < 1e-5 ? 0 : redondo(antes + sube, 6),
      paga: Math.round(dineroDeRutas(partida, pais)),
    });
  }
  if (Object.keys(atrapados).length) rutas.atrapados = atrapados;
  else delete rutas.atrapados;
  // El petróleo y el gas que no pueden salir de un golfo o de un mar cerrado.
  const crudo: Record<string, number> = {};
  for (const { paso, corte } of mal) {
    const suyos = (config.encerrados as Partial<Record<Paso, Record<string, number>>>)[paso] ?? {};
    for (const [pais, n] of Object.entries(suyos))
      if (corte * n > 0.005)
        crudo[pais] = redondo(Math.min(0.97, (crudo[pais] ?? 0) + corte * n), 3);
  }
  if (Object.keys(crudo).length) rutas.crudo = crudo;
  else delete rutas.crudo;
}
/** Solo se guarda lo que no es cero. */
export function ponerLoSuyo({ comercio: x }: ConComercio, cambios: Partial<RutasPais>): void {
  const va: RutasPais = { ...x.rutas, ...cambios };
  if (!va.vende) delete va.vende;
  if (!va.cesta) delete va.cesta;
  if (!va.paga) delete va.paga;
  if (va.rumbo && !Object.keys(va.rumbo).length) delete va.rumbo;
  if (Object.keys(va).length) x.rutas = va;
  else delete x.rutas;
}
/** El peligro de cada paso: baja con los que lo protegen y sube cuando se van. */
export function moverPeligro(partida: Partida, azar: Azar): Paso[] {
  const { rutas, fecha } = partida;
  const suben: Paso[] = [];
  const yo = partida.jugador.paisId;
  for (const paso of Object.keys(R.base) as Paso[]) {
    let suyos = rutas!.protegen[paso] ?? [];
    const hoy = peligroDe(partida, paso);
    const [poco, seVa] = R.deja as [number, number];
    const [mucho, vuelve] = R.vuelve as [number, number];
    // Los demás países: se van si ya no hace falta, y vuelven si hace.
    if (hoy < poco) suyos = suyos.filter((x) => x === yo || !azar.probabilidad(seVa));
    else if (hoy > mucho) {
      const van = listaDe(R.podrian).filter((x) => x !== yo && !suyos.includes(x));
      suyos = [
        ...suyos,
        ...van.filter(
          (x) => (porDondePasa(x)[paso]?.compra ?? 0) > 0.03 && azar.probabilidad(vuelve),
        ),
      ];
    }
    if (suyos.length) rutas!.protegen[paso] = suyos;
    else delete rutas!.protegen[paso];
    const va = entre(
      conEscolta(baseDe(paso, fecha) + amenazaEn(partida, paso), suyos.length),
      0,
      1,
    );
    const queda = redondo(hoy + (va - hoy) / (va > hoy ? 2 : R.tarda));
    rutas!.peligro[paso] = queda;
    if (hoy < R.avisa && queda >= R.avisa) suben.push(paso);
  }
  if (rutas!.amenaza && rutas!.amenaza.hasta <= fecha) delete rutas!.amenaza;
  return suben;
}
/** Lo que puede pasar este mes: accidentes, sequías, revueltas en el país dueño y amenazas. Se sabe el día en que pasa. */
export function loQuePasaEnLosPasos(
  partida: Partida,
  azar: Azar,
  hayRevuelta: (pais: string) => boolean,
): { amenaza?: Paso } {
  const { rutas, fecha } = partida;
  const r = rutas!;
  const dura = ([min, max]: number[]): number =>
    min! + Math.floor((max! - min! + 1) * azar.siguiente());
  const corta = (paso: Paso, por: CausaDeCorte, cuanto: number, dias: number): void => {
    if (r.cortes.some((c) => c.paso === paso && c.hasta > fecha)) return;
    const desde = sumarDias(fecha, 1 + Math.floor(26 * azar.siguiente()));
    r.cortes.push({ paso, por, cuanto, desde, hasta: sumarDias(desde, dias) });
  };
  r.cortes = r.cortes.filter((c) => c.hasta > sumarMeses(fecha, -1));
  for (const paso of PASOS) {
    const x: { accidente: number; dias: number[]; sequia?: number } = P[paso];
    // (Con más barcos y menos sitio, más accidentes.)
    const canal = (CANALES as readonly string[]).includes(paso)
      ? r.canales[paso as CanalConPeaje]
      : null;
    const lleno = canal ? canal.pasan / sitioDe(canal) + 0.3 : 1;
    if (azar.probabilidad((x.accidente * lleno) / 12)) corta(paso, 'accidente', 1, dura(x.dias));
    if (x.sequia && azar.probabilidad(x.sequia / 12)) corta(paso, 'sequia', Q.cuanto, dura(Q.dias));
    if (K.pasos.includes(paso) && hayRevuelta(duenosDe(paso)[0]!) && azar.probabilidad(K.mes))
      corta(paso, 'conflicto', K.cuanto, dura(K.dias));
  }
  // Quien manda en Ormuz amenaza si le han puesto muchas sanciones.
  const [iran] = duenosDe('ormuz') as [string];
  const pesan = (partida.sanciones ?? [])
    .filter((s) => s.a === iran)
    .reduce((n, s) => n + s.nivel, 0);
  if (iran === partida.jugador.paisId || pesan < T.sanciones) return {};
  if (r.amenaza) {
    if (azar.probabilidad(T.cierra / T.meses)) corta('ormuz', 'tension', T.cuanto, dura(T.dias));
    return {};
  }
  if (!azar.probabilidad(T.mes)) return {};
  r.amenaza = { paso: 'ormuz', hasta: sumarMeses(fecha, T.meses) };
  return { amenaza: 'ormuz' };
}
/** Lo que pasa por cada canal y lo que cobra su dueño: lo que cambia frente a 2010 va al Estado. */
export function mesDeCanales(partida: Partida): CanalConPeaje[] {
  const { rutas, fecha } = partida;
  const acaban: CanalConPeaje[] = [];
  for (const canal of CANALES) {
    const x = rutas!.canales[canal];
    if (x.obra && x.obra.hasta <= fecha) {
      x.ancho = redondo((x.ancho ?? 0) + P[canal].obra.mas);
      delete x.obra;
      acaban.push(canal);
    }
    const va = Math.min(sitioDe(x), haciaDonde(partida, canal) * J.pasan[x.peaje + 1]!);
    x.pasan = redondo(x.pasan + (va - x.pasan) / J.tarda);
    x.cobra = Math.round(
      P[canal].cobra * x.pasan * J.precio[x.peaje + 1]! * (1 - cortadoEn(partida, canal)),
    );
  }
  return acaban;
}
/** Lo que gana o le cuesta al Estado cada año por las rutas (dólares de 2010; negativo: cuesta). */
export function dineroDeRutas(partida: Partida, pais: string): number {
  const { rutas, fecha } = partida;
  if (!rutas) return 0;
  const canal = canalDe(pais);
  let n = 0;
  if (canal) {
    const x = rutas.canales[canal];
    n += x.cobra - P[canal].cobra;
    if (x.obra && !x.obra.pagada && x.obra.hasta > fecha)
      n -= (12 * P[canal].obra.cuesta) / P[canal].obra.meses;
  }
  for (const paso of PASOS)
    if (protege(partida, pais, paso)) n -= 12 * loQueCuestaProteger(partida, pais);
  return n;
}
/** Lo que cuesta al mes tener barcos de guerra en un paso: un país pequeño manda menos. */
export function loQueCuestaProteger(partida: Partida, pais: string): number {
  const pib = partida.paises[pais]?.economia?.pib ?? 0;
  return R.cuesta * entre((pib / 1e12) ** 0.5, 0.3, 3);
}
export const obraDe = (canal: CanalConPeaje): { cuesta: number; meses: number; mas: number } =>
  P[canal].obra;
/** Lo que no llega este mes de un contrato por un paso cortado, y en cuál (tanto por uno). */
export function loQueRetiene(
  partida: Partida,
  { vende, compra }: { vende: string; compra: string },
): { paso: Paso; falta: number } | null {
  if (!partida.rutas?.cortes.length) return null;
  const camino = caminoEntre(vende, compra);
  let peor: { paso: Paso; falta: number } | null = null;
  for (const paso of PASOS) {
    if (!camino?.puntos.includes(paso)) continue;
    const corte = cortadoEn(partida, paso);
    if (corte < 0.02) continue;
    const otro = caminoEntre(vende, compra, paso);
    const x = {
      ...{ vende: 0, compra: 0 },
      rodeo: otro ? (otro.km - camino.km) / Math.max(1500, camino.km) : 0,
      sinSalida: otro ? 0 : 1,
    };
    const { falta } = cuentaDe(x, rumboDe(partida, compra, paso), corte, 0);
    const suya = falta * porMar(vende, compra);
    if (suya > (peor?.falta ?? 0.01)) peor = { paso, falta: suya };
  }
  return peor;
}
/** Los que más usan un paso: de los que más compran por él. */
export function losQueMasPasan(partida: Partida, paso: Paso, n: number): string[] {
  const lista: [string, number][] = [];
  for (const [pais, { economia }] of Object.entries(partida.paises)) {
    const parte = porDondePasa(pais)[paso]?.compra;
    if (parte && economia)
      lista.push([pais, parte * economia.pib * economia.demanda.importaciones]);
  }
  return lista
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([pais]) => pais);
}
/** Lo que usa decidir-rutas.ts. */
export const ajustesDeRutas = {
  avisa: config.avisa,
  ayuda: E.ayuda,
  cadaPeaje: J.cada,
  clientes: J.clientes,
  mira: K.mira,
  fuerza: K.fuerza,
  ia: config.ia,
};
