/**
 * La fama en el mundo de los productos de cada país (0.60.3): la moda de uno, los coches de otro, el vino, el café… Con más fama
 * se vende más caro y se vende más. Se gana despacio, invirtiendo en unos pocos productos y exigiendo calidad, y se pierde
 * deprisa con un escándalo: hay que decidir si se retira todo, se investiga o se niega.
 *
 * Aquí solo se cuenta lo que cambia desde 2010: lo de entonces ya está en lo que vende cada país. Motor puro, sin interfaz; los
 * parámetros, en config/marcas.json.
 */
import type { Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import {
  BIENES_DE_SECTOR,
  loQueHayDe,
  precioDeHoy,
  ramaDe,
  repartoDe,
  type Bien,
  type BienDeSector,
} from './bienes';
import { conComercio, type ConComercio } from './comercio';
import config from './config/marcas.json';
import { anotar } from './decidir-contratos';
import type { TipoDecision } from './decisiones-ia';
import { sumarDias, sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import type { Rama } from './ramas';
import { enLaImagen } from './visitas';

const {
  apoyo: P,
  sello: C,
  tarda: T,
  efectos: E,
  escandalo: X,
  salidas: S,
  rival: R,
  ia: I,
} = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const uno = (n: number): number => Math.round(10 * n) / 10;

const DE2010 = Object.fromEntries(
  Object.entries(config.de2010).map(([bien, lista]) => [
    bien,
    Object.fromEntries(lista.split(' ').map((x) => [x.slice(0, 3), Number(x.slice(3))])),
  ]),
) as Partial<Record<BienDeSector, Record<string, number>>>;
/** Los productos que pueden tener fama: los que tienen marca. El acero o los cereales se venden igual sean de donde sean. */
export const BIENES_CON_MARCA: readonly BienDeSector[] = BIENES_DE_SECTOR.filter((b) => DE2010[b]);
export const esDeMarca = (bien: Bien): bien is BienDeSector =>
  (BIENES_CON_MARCA as readonly Bien[]).includes(bien);
export type QuePasa = keyof typeof config.que;
export type NivelMarca = 0 | 1 | 2 | 3;
export const NIVELES_MARCA: readonly NivelMarca[] = [0, 1, 2, 3];
export const PRODUCTOS_A_LA_VEZ = P.cuantos;
export type SalidaEscandalo = 'retirar' | 'investigar' | 'negar';
export const SALIDAS_ESCANDALO: readonly SalidaEscandalo[] = ['retirar', 'investigar', 'negar'];
export interface Escandalo {
  que: QuePasa;
  hasta: string;
  /** Los puntos de fama que faltan por perder. */
  pierde: number;
}
export interface Marca {
  /** La fama de hoy (0 a 100). */
  fama: number;
  /** Lo que se vende de más (o de menos) que con la fama de 2010 (tanto por uno). */
  vende?: number;
  nivel?: 1 | 2 | 3;
  sello?: true;
  /** Lo que se vende de menos por un escándalo (tanto por uno), y hasta cuándo. */
  cae?: { cuanto: number; hasta: string };
  escandalo?: Escandalo;
  /** Se vende más porque un rival tiene un escándalo. */
  gana?: { cuanto: number; hasta: string; a: string };
}
export type Marcas = Partial<Record<BienDeSector, Marca>>;
/** Lo que nota un país por la fama de sus productos (dólares de 2010 al año; `vende`, logaritmo; los sectores, parte). */
export interface Prestigio {
  vende: number;
  precio: number;
  /** Lo que paga el Estado por mejorarla. */
  paga: number;
  sectores: Partial<Record<Rama, number>>;
}
export type AccionMarcas =
  | { bien: BienDeSector; nivel?: NivelMarca; sello?: boolean }
  | { bien: BienDeSector; salida: SalidaEscandalo };

/** La fama que tenía un producto en 2010. */
export function famaDe2010(partida: Partida, pais: string, bien: BienDeSector): number {
  const suya = DE2010[bien]?.[pais];
  const renta = partida.paises[pais]?.economia?.nivelRenta;
  return suya ?? (renta ? config.sinDato[renta] : 30);
}
export const marcaDe = (
  estado: Pick<ConComercio, 'comercio'> | undefined,
  bien: string,
): Marca | undefined => (estado?.comercio.marcas as Record<string, Marca> | undefined)?.[bien];
export const famaDeMarca = (partida: Partida, pais: string, bien: BienDeSector): number =>
  marcaDe(partida.paises[pais] as ConComercio | undefined, bien)?.fama ??
  famaDe2010(partida, pais, bien);
export const seInvierteEn = ({ comercio }: Pick<ConComercio, 'comercio'>): BienDeSector[] =>
  (Object.entries(comercio.marcas ?? {}) as [BienDeSector, Marca][]).flatMap(([bien, m]) =>
    m.nivel ? [bien] : [],
  );

// ── Lo que cambia ──

export interface CambiaPorMarca {
  /** Lo que sube (o baja) el precio al que se vende, y lo que se vende de más (tanto por uno). */
  precio: number;
  ventas: number;
}
/** Lo que se nota de que un producto tenga más (o menos) fama que en 2010. */
export function cambiaPorMarca(partida: Partida, pais: string, bien: Bien): CambiaPorMarca {
  const m = marcaDe(partida.paises[pais] as ConComercio | undefined, bien);
  return m && esDeMarca(bien)
    ? cambiaCon(m, famaDe2010(partida, pais, bien))
    : { precio: 0, ventas: 0 };
}
function cambiaCon({ fama, sello, cae, gana }: Marca, de2010: number): CambiaPorMarca {
  const mas = fama - de2010;
  return {
    precio: E.precio * mas - (sello ? C.cuesta : 0),
    ventas: E.ventas * mas - (cae?.cuanto ?? 0) + (gana?.cuanto ?? 0),
  };
}
/** Lo que vende fuera al año de un producto, sin contar la fama que ha ganado o perdido (dólares de 2010). */
export function loQueSeVende(partida: Partida, pais: string, bien: BienDeSector): number {
  const { sobra = 0 } = loQueHayDe(partida, pais, [bien]).get(bien) ?? {};
  const m = marcaDe(partida.paises[pais] as ConComercio | undefined, bien);
  return (sobra * precioDeHoy(partida, bien)) / (1 + (m?.vende ?? 0));
}
/** Los productos con marca que más vende fuera un país, de más a menos (dólares de 2010 al año). */
export function susProductos(
  partida: Partida,
  pais: string,
): { bien: BienDeSector; vende: number }[] {
  const hay = loQueHayDe(partida, pais, BIENES_CON_MARCA);
  return BIENES_CON_MARCA.map((bien) => ({
    bien,
    vende: (hay.get(bien)?.sobra ?? 0) * precioDeHoy(partida, bien),
  })).sort((a, b) => b.vende - a.vende);
}
/** Lo que cuesta al año invertir en un producto (dólares de 2010). */
export const loQueCuestaLaMarca = (vende: number, nivel: NivelMarca): number =>
  nivel ? Math.max(P.minimo * nivel, P.cuesta[nivel]! * vende) : 0;
/** Apunta lo que nota el país por la fama de sus productos: lo que vende, lo que cobra, sus sectores y lo que paga. */
function notarFama(partida: Partida, pais: string, estado: ConComercio): void {
  const { comercio: x, economia } = estado;
  const suyos = Object.entries(x.marcas ?? {}) as [BienDeSector, Marca][];
  if (!suyos.length) {
    delete x.prestigio;
    return;
  }
  const hay = loQueHayDe(
    partida,
    pais,
    suyos.map(([bien]) => bien),
  );
  const p: Prestigio = { vende: 0, precio: 0, paga: 0, sectores: {} };
  let ventas = 0;
  for (const [bien, m] of suyos) {
    const { sobra = 0, hace = 0 } = hay.get(bien) ?? {};
    const precio = precioDeHoy(partida, bien);
    const vende = (sobra * precio) / (1 + (m.vende ?? 0));
    const cambia = cambiaCon(m, famaDe2010(partida, pais, bien));
    m.vende = Number(cambia.ventas.toFixed(4));
    ventas += vende * cambia.ventas;
    p.precio += vende * (1 + cambia.ventas) * cambia.precio;
    p.paga += loQueCuestaLaMarca(vende, m.nivel ?? 0);
    const rama = ramaDe(bien);
    const parte = (vende * cambia.ventas) / Math.max(1, hace * precio);
    p.sectores[rama] = Number(
      ((p.sectores[rama] ?? 0) + entre(parte, -0.3, 0.3) * repartoDe(pais)[bien].hace).toFixed(5),
    );
  }
  const fuera = Math.max(1, economia.pib * economia.demanda.exportaciones);
  p.vende = Number(Math.log(1 + entre(ventas / fuera, -0.3, 0.3)).toFixed(5));
  p.precio = Math.round(p.precio);
  p.paga = Math.round(p.paga);
  x.prestigio = p;
}

/** La fama a la que va un producto con lo que se hace por él. */
function haciaDonde(de2010: number, nivel: NivelMarca, sello: boolean): number {
  // (Cuanto más arriba se está, menos sube.)
  const hueco = entre((P.techo - de2010) / 45, 0, 1);
  return Math.min(P.techo, de2010 + hueco * (P.sube[nivel]! + (sello ? C.sube : 0)));
}
/** La probabilidad de un escándalo este mes. */
export const riesgoDeEscandalo = (fama: number, sello: boolean): number =>
  (X.mes[0]! + X.mes[1]! * fama) * (sello ? C.riesgo : 1);

export interface PrevisionMarca {
  no: 'imposible' | 'muchos' | null;
  /** La fama de hoy, la de 2010 y la que tendría con el tiempo. */
  fama: number;
  de2010: number;
  llega: number;
  /** Los años que tarda en hacer casi todo el camino. */
  anios: number;
  /** Lo que cuesta al Estado, lo que ganan las empresas por el precio y lo que se vende de más, al año (dólares corrientes). */
  cuesta: number;
  precio: number;
  ventas: number;
  /** La probabilidad de un escándalo en un año. */
  riesgo: number;
}
export function preverMarca(
  partida: Partida,
  pais: string,
  bien: BienDeSector,
  nivel: NivelMarca,
  sello: boolean,
): PrevisionMarca {
  const estado = partida.paises[pais];
  const fama = famaDeMarca(partida, pais, bien);
  const de2010 = famaDe2010(partida, pais, bien);
  const llega = haciaDonde(de2010, nivel, sello);
  const vende = loQueSeVende(partida, pais, bien);
  const con = cambiaCon({ fama: llega, ...(sello ? { sello } : {}) }, de2010);
  const precios = estado?.economia?.nivelPrecios ?? 1;
  const otros = conComercio(estado) ? seInvierteEn(estado).filter((b) => b !== bien) : [];
  return {
    no:
      !conComercio(estado) || !BIENES_CON_MARCA.includes(bien) || vende <= 0
        ? 'imposible'
        : nivel && otros.length >= P.cuantos
          ? 'muchos'
          : null,
    ...{ fama, de2010, llega: Math.round(llega) },
    anios: Math.round(Math.log(5) / T[llega >= fama ? 'sube' : 'baja'] / 12),
    cuesta: loQueCuestaLaMarca(vende, nivel) * precios,
    precio: vende * (1 + con.ventas) * con.precio * precios,
    ventas: vende * con.ventas * precios,
    riesgo: 1 - (1 - riesgoDeEscandalo(llega, sello)) ** 12,
  };
}

export interface PrevisionEscandalo {
  no: 'dinero' | null;
  /** Lo que paga el Estado (dólares corrientes). */
  cuesta: number;
  /** La fama que se pierde de aquí en adelante, y lo que se deja de vender mientras dura (tanto por uno). */
  fama: number;
  cae: number;
  popularidad: number;
  /** Al negarlo: la probabilidad de que se crea y lo que se pierde si no. */
  cree?: number;
  siNo?: number;
}
export function preverEscandalo(
  partida: Partida,
  pais: string,
  bien: BienDeSector,
  salida: SalidaEscandalo,
): PrevisionEscandalo | null {
  const estado = partida.paises[pais];
  const m = conComercio(estado) ? marcaDe(estado, bien) : undefined;
  if (!conComercio(estado) || !m?.escandalo) return null;
  const { pierde } = m.escandalo;
  const cae = m.cae?.cuanto ?? 0;
  if (salida === 'negar') {
    const { cree, bien: bueno, mal, popularidad } = S.negar;
    const [base, porPunto] = cree as [number, number];
    return {
      ...{ no: null, cuesta: 0, popularidad },
      fama: uno(bueno * pierde),
      cae: cae * 0.5,
      cree: entre(base + porPunto * ((estado.imagen?.nota ?? 50) - 50), 0.05, 0.6),
      siNo: uno(mal * pierde),
    };
  }
  const { cuesta, queda, cae: sigue } = S[salida];
  const paga = cuesta * loQueSeVende(partida, pais, bien) * estado.economia.nivelPrecios;
  return {
    no: estado.tesoreria < paga ? 'dinero' : null,
    ...{ cuesta: paga, fama: uno(queda * pierde), cae: cae * sigue, popularidad: 0 },
  };
}

// ── Lo que se decide y lo que pasa ──

function suya(partida: Partida, pais: string, estado: ConComercio, bien: BienDeSector): Marca {
  const marcas = (estado.comercio.marcas ??= {});
  return (marcas[bien] ??= { fama: famaDe2010(partida, pais, bien) });
}
const contar = (
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  datos: Parameters<typeof anotar>[3],
  mas: Parameters<typeof anotar>[4] = {},
): Acontecimiento => anotar(partida, pais, tipo, datos, mas);
export function decidirMarcas(
  partida: Partida,
  pais: string,
  accion: AccionMarcas,
  azar: Azar,
): Marca | null {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !BIENES_CON_MARCA.includes(accion.bien)) return null;
  const { bien } = accion;
  if ('salida' in accion) return responder(partida, pais, estado, bien, accion.salida, azar);
  const antes = marcaDe(estado, bien);
  const nivel = accion.nivel ?? antes?.nivel ?? 0;
  const sello = accion.sello ?? antes?.sello ?? false;
  if (nivel === (antes?.nivel ?? 0) && sello === !!antes?.sello) return null;
  const p = preverMarca(partida, pais, bien, nivel, sello);
  if (p.no) return null;
  const m = suya(partida, pais, estado, bien);
  if (nivel) m.nivel = nivel;
  else delete m.nivel;
  if (sello) m.sello = true;
  else delete m.sello;
  notarFama(partida, pais, estado);
  contar(
    partida,
    pais,
    'marcaPlan',
    { marca: { bien, nivel, ...(sello ? { sello } : {}) } },
    { coste: p.cuesta, intensidad: 1 },
  );
  return m;
}
function responder(
  partida: Partida,
  pais: string,
  estado: ConComercio,
  bien: BienDeSector,
  salida: SalidaEscandalo | 'nada',
  azar: Azar,
): Marca | null {
  const m = marcaDe(estado, bien);
  if (!m?.escandalo) return null;
  const { que, pierde } = m.escandalo;
  const p = salida === 'nada' ? null : preverEscandalo(partida, pais, bien, salida);
  if (p?.no) return null;
  const cree = p?.cree === undefined || azar.probabilidad(p.cree);
  const pierdeAhora = p ? (cree ? p.fama : p.siNo!) : S.nada.queda * pierde;
  if (p) {
    estado.tesoreria -= p.cuesta;
    if (m.cae) m.cae = { ...m.cae, cuanto: Number((cree ? p.cae : m.cae.cuanto).toFixed(3)) };
  }
  m.fama = uno(entre(m.fama - pierdeAhora, 5, 100));
  delete m.escandalo;
  notarFama(partida, pais, estado);
  if (!cree) {
    const [puntos, meses] = X.imagen as [number, number];
    enLaImagen(partida, pais, 1.5 * puntos, meses, 'palabra');
  }
  contar(
    partida,
    pais,
    'marcaSalida',
    { marca: { bien, que, salida, cree, fama: Math.round(m.fama) } },
    {
      coste: p?.cuesta ?? 0,
      aviso: salida === 'nada' || salida === 'negar',
      popularidad: cree ? 0 : (p?.popularidad ?? 0),
    },
  );
  return m;
}
/** Empieza un escándalo con un producto de un país. */
export function escandalo(
  partida: Partida,
  pais: string,
  bien: BienDeSector,
  que: QuePasa,
  golpe: number,
): void {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return;
  const yo = partida.jugador.paisId;
  const m = suya(partida, pais, estado, bien);
  const [cuanto, meses] = X.cae as [number, number];
  m.fama = uno(entre(m.fama - X.ya * golpe, 5, 100));
  m.cae = {
    cuanto: Number(((cuanto * golpe) / X.golpe[1]!).toFixed(3)),
    hasta: sumarMeses(partida.fecha, meses),
  };
  notarFama(partida, pais, estado);
  const [puntos, dura] = X.imagen as [number, number];
  enLaImagen(partida, pais, puntos, dura, 'palabra');
  const pierde = uno((1 - X.ya) * golpe);
  if (pais === yo) {
    const hasta = sumarDias(partida.fecha, X.plazo);
    m.escandalo = { que, hasta, pierde };
    contar(
      partida,
      yo,
      'marcaEscandalo',
      { marca: { bien, que, hasta, fama: Math.round(m.fama) } },
      { aviso: true, importante: true, intensidad: 3 },
    );
    return;
  }
  // (Los demás suelen investigar y retirarlo; pierden la mitad.)
  m.fama = uno(entre(m.fama - pierde / 2, 5, 100));
  const propio = partida.paises[yo];
  if (!conComercio(propio)) return;
  const vende = loQueSeVende(partida, yo, bien);
  const fuera = propio.economia.pib * propio.economia.demanda.exportaciones;
  const cuenta = vende / Math.max(1, fuera);
  if (cuenta > R.avisa / 2) {
    suya(partida, yo, propio, bien).gana = {
      cuanto: Number((R.vende * (golpe / X.golpe[1]!) * 1.5).toFixed(3)),
      hasta: sumarMeses(partida.fecha, R.meses),
      a: pais,
    };
  }
  contar(
    partida,
    pais,
    'marcaAjena',
    { marca: { bien, que }, con: yo, parte: cuenta },
    { intensidad: 2 },
  );
}
/** Un mes: la fama sube o baja poco a poco, y lo que ha pasado se olvida. */
export function mesDeMarcas(partida: Partida, pais: string): void {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !estado.comercio.marcas) return;
  const { fecha } = partida;
  const { marcas } = estado.comercio;
  for (const [bien, m] of Object.entries(marcas) as [BienDeSector, Marca][]) {
    if (m.cae && m.cae.hasta <= fecha) delete m.cae;
    if (m.gana && m.gana.hasta <= fecha) delete m.gana;
    const de2010 = famaDe2010(partida, pais, bien);
    const va = m.escandalo ? m.fama : haciaDonde(de2010, m.nivel ?? 0, !!m.sello);
    const sube = va > m.fama;
    const tarda = (sube ? T.sube : T.baja) * (sube && m.gana && m.nivel ? T.rival : 1);
    m.fama = Math.round(100 * (m.fama + tarda * (va - m.fama))) / 100;
    // (Lo que ha vuelto a como estaba en 2010 no hace falta guardarlo.)
    const igual = Math.abs(m.fama - de2010) < 0.3;
    if (igual && !m.nivel && !m.sello && !m.cae && !m.gana && !m.escandalo) delete marcas[bien];
  }
  if (!Object.keys(marcas).length) delete estado.comercio.marcas;
  notarFama(partida, pais, estado);
}
const QUE = Object.entries(config.que) as [QuePasa, readonly string[]][];
export const loQuePuedePasar = (bien: BienDeSector): QuePasa[] =>
  QUE.flatMap(([que, bienes]) => (bienes.includes(bien) ? [que] : []));
const alAzar = (azar: Azar): number => {
  const [min, max] = X.golpe as [number, number];
  return Math.round(min + (max - min) * azar.siguiente());
};
function algunEscandalo(partida: Partida, yo: string, azar: Azar): void {
  const estado = partida.paises[yo];
  if (!conComercio(estado)) return;
  const suyos = susProductos(partida, yo).slice(0, X.mira);
  for (const { bien, vende } of suyos) {
    const m = marcaDe(estado, bien);
    if (vende <= 0 || m?.escandalo || m?.cae) continue;
    const fama = famaDeMarca(partida, yo, bien);
    if (!azar.probabilidad(riesgoDeEscandalo(fama, !!m?.sello))) continue;
    const pasa = loQuePuedePasar(bien);
    if (pasa.length) escandalo(partida, yo, bien, azar.elegir(pasa), alAzar(azar));
    return;
  }
  // En otro país, con algo que también vende el del jugador.
  if (!suyos.length || !azar.probabilidad(R.mes)) return;
  const { bien } = azar.elegir(suyos);
  const conFama = Object.keys(DE2010[bien] ?? {}).filter(
    (p) => p !== yo && famaDeMarca(partida, p, bien) >= 60,
  );
  const pasa = loQuePuedePasar(bien);
  if (conFama.length && pasa.length)
    escandalo(partida, azar.elegir(conFama), bien, azar.elegir(pasa), alAzar(azar));
}
/** Los demás países también apuestan por algún producto, y a veces lo dejan. */
function losDemas(partida: Partida, yo: string, azar: Azar): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (pais === yo || !conComercio(estado) || estado.economia.pib < I.pib) continue;
    const suyos = seInvierteEn(estado);
    if (suyos.length && azar.probabilidad(I.deja * (estado.tesoreria < 0 ? 4 : 1))) {
      delete marcaDe(estado, azar.elegir(suyos))!.nivel;
      continue;
    }
    if (suyos.length >= I.cuantos || estado.tesoreria < 0 || !azar.probabilidad(I.mes)) continue;
    const { bien, vende } = azar.elegir(susProductos(partida, pais).slice(0, I.mira));
    if (vende > 0) suya(partida, pais, estado, bien).nivel = azar.probabilidad(0.5) ? 1 : 2;
  }
}
export const sistemaMarcas: Sistema = (pasos, partida, azar) => {
  const yo = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'mensual') {
      for (const pais of Object.keys(partida.paises)) mesDeMarcas(partida, pais);
      algunEscandalo(partida, yo, azar);
      losDemas(partida, yo, azar);
    }
    if (ritmo !== 'diario') continue;
    const estado = partida.paises[yo];
    if (conComercio(estado)) {
      for (const [bien, m] of Object.entries(estado.comercio.marcas ?? {}) as [
        BienDeSector,
        Marca,
      ][])
        if (m.escandalo && m.escandalo.hasta <= fecha)
          responder(partida, yo, estado, bien, 'nada', azar);
    }
    if (!partida.opciones.eventosHistoricos) continue;
    for (const [dia, pais, bien, que, golpe] of config.historia as [
      string,
      string,
      BienDeSector,
      QuePasa,
      number,
    ][])
      if (dia === fecha) escandalo(partida, pais, bien, que, golpe);
  }
};
/** Los países con más fama en un producto, de más a menos. */
export function losMasFamosos(
  partida: Partida,
  bien: BienDeSector,
): { pais: string; fama: number }[] {
  const quienes = new Set([
    ...Object.keys(DE2010[bien] ?? {}),
    ...Object.keys(partida.paises).filter((p) =>
      marcaDe(partida.paises[p] as ConComercio | undefined, bien),
    ),
  ]);
  return [...quienes]
    .filter((p) => partida.paises[p])
    .map((pais) => ({ pais, fama: famaDeMarca(partida, pais, bien) }))
    .sort((a, b) => b.fama - a.fama);
}
