/**
 * Limitar o prohibir que un producto se venda fuera (mejora del comercio). Lo que no sale se queda en el país y baja de precio;
 * a cambio se vende menos, el sector produce menos y los clientes buscan a otro y lo recuerdan. Si el país vende mucho de ese
 * producto, sube en todo el mundo, hasta que los demás producen lo que falta. Dentro de una unión aduanera se puede seguir
 * vendiendo, y los contratos firmados se respetan.
 *
 * Los demás países también lo hacen: con una mala cosecha, o si la comida sube mucho. Motor puro, sin interfaz; los parámetros,
 * en config/limites.json.
 */
import type { Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import {
  BIENES_DE_SECTOR,
  grupoDe,
  loQueHayDe,
  precioDeHoy,
  ramaDe,
  repartoDe,
  type Bien,
  type BienDeSector,
} from './bienes';
import { conComercio, parteDe, type ConComercio } from './comercio';
import config from './config/limites.json';
import productos from './config/mercado-mundial.json';
import { anotar } from './decidir-contratos';
import { sumarMeses } from './efectos';
import { cambiaEn, mercadoDe } from './mercado-mundial';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { habitantesDe } from './presupuesto';
import type { Rama } from './ramas';
import { apuntarEntre } from './relaciones';
import { aduanaDe, paisesDeLaAduana } from './tratados';

const { sale: SALE, efectos: E, gusto: G, clientes: K, ia: A } = config;
const COME = productos.nota.come as BienDeSector[];
/** Cuánto se nota en los precios de casa lo que se queda: la comida, más que lo demás. */
const enLaCesta = (bien: BienDeSector): number => (COME.includes(bien) ? E.cesta : E.demas);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, c = 4): number => Number(n.toFixed(c));

/** Cuánto se limita: 0, nada; 1, la mitad; 2, todo. */
export type NivelLimite = 0 | 1 | 2;
export interface Limite {
  nivel: 1 | 2;
  /** La parte de lo que se vendía fuera que deja de salir (no cuenta lo que va a la unión aduanera). */
  corta: number;
  /** Lo que vendía de todo el mundo (0 a 1): lo que falta en él. */
  pesa: number;
  desde: string;
  /** Hasta cuándo; sin decirlo, hasta que se quite. */
  hasta?: string;
}
/** Los productos que se pueden limitar: los que se llevan de un sitio a otro y no tienen su propio mercado. */
export const BIENES_QUE_SE_LIMITAN: readonly BienDeSector[] = BIENES_DE_SECTOR.filter(
  (b) => grupoDe(b) !== 'servicios',
);
export const limiteDe = (
  estado: Pick<ConComercio, 'comercio'> | undefined,
  bien: string,
): Limite | undefined => estado?.comercio.limites?.[bien as BienDeSector];

/** La parte de lo que vende fuera un país que no va a su unión aduanera. */
export function fueraDeSuUnion(partida: Partida, pais: string): number {
  const suyos = paisesDeLaAduana(partida, aduanaDe(partida, pais)).filter((a) => a !== pais);
  return entre(1 - suyos.reduce((n, a) => n + parteDe(pais, a), 0) / 100, 0, 1);
}
/** Si quien vende no puede firmar un contrato nuevo con ese país. */
export function loImpideUnLimite(
  partida: Partida,
  vende: string,
  compra: string,
  bien: string,
): boolean {
  const estado = partida.paises[vende];
  if (!conComercio(estado) || limiteDe(estado, bien)?.nivel !== 2) return false;
  return (
    aduanaDe(partida, vende) !== aduanaDe(partida, compra) || aduanaDe(partida, vende) === vende
  );
}

// ── Lo que se prevé ──

export interface PrevisionLimite {
  no: 'imposible' | 'igual' | 'nada' | null;
  /** Lo que deja de venderse fuera al año (dólares de 2010) y la parte de todo lo que se vende. */
  pierde: number;
  parte: number;
  /** Lo que cambian la producción del sector, los precios de casa y el precio del mundo (tanto por uno). */
  sector: number;
  precios: number;
  mundo: number;
  gusto: number;
  /** Los que más lo notarían. */
  clientes: { pais: string; puntos: number }[];
}
/** Lo que falta en el mundo por los límites de todos, de cada producto: menos, según pasa el tiempo. */
export function faltaPorLimites(partida: Partida): Partial<Record<BienDeSector, number>> {
  const falta: Partial<Record<BienDeSector, number>> = {};
  for (const estado of Object.values(partida.paises)) {
    if (!conComercio(estado) || !estado.comercio.limites) continue;
    for (const [bien, l] of Object.entries(estado.comercio.limites) as [BienDeSector, Limite][]) {
      falta[bien] = (falta[bien] ?? 0) + l.corta * l.pesa * loQueQueda(l, partida.fecha);
    }
  }
  return falta;
}
/** Lo que aún falta de lo que no sale: los demás van produciendo más. */
export const loQueQueda = ({ desde }: Pick<Limite, 'desde'>, fecha: string): number =>
  0.5 ** (Math.max(0, Date.parse(fecha) - Date.parse(desde)) / (30.44 * 864e5 * E.dura));

const NADA: Omit<PrevisionLimite, 'no'> = {
  pierde: 0,
  parte: 0,
  sector: 0,
  precios: 0,
  mundo: 0,
  gusto: 0,
  clientes: [],
};
export function preverLimite(
  partida: Partida,
  pais: string,
  bien: BienDeSector,
  nivel: NivelLimite,
): PrevisionLimite {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !BIENES_QUE_SE_LIMITAN.includes(bien))
    return { ...NADA, no: 'imposible' };
  const hoy = limiteDe(estado, bien);
  if ((hoy?.nivel ?? 0) === nivel) return { ...NADA, no: 'igual' };
  const { economia } = estado;
  const hay = loQueHayDe(partida, pais, [bien]).get(bien)!;
  // (Lo que saldría sin ningún límite.)
  const sinLimite = hay.sobra / Math.max(0.02, 1 - (hoy?.corta ?? 0));
  const corta = (1 - SALE[nivel]!) * fueraDeSuUnion(partida, pais);
  const cambia = corta - (hoy?.corta ?? 0);
  const vale = sinLimite * precioDeHoy(partida, bien);
  const fuera = Math.max(1, economia.pib * economia.demanda.exportaciones);
  const pierde = cambia * vale;
  if (nivel && !(vale > 1e6)) return { ...NADA, no: 'nada' };
  const come = COME.includes(bien);
  const sube = cambiaEn(partida, bien);
  const deCasa = pierde / Math.max(1, economia.pib);
  const gusta =
    nivel > (hoy?.nivel ?? 0)
      ? (come ? Math.min(G.maximo, 10 * G.sube * Math.max(0, sube)) : 0) -
        Math.min(G.peor, 100 * G.productores * deCasa)
      : G.quita * Math.min(G.peor, -100 * G.productores * deCasa) - (come && sube > 0.05 ? 0.5 : 0);
  const mercado = mercadoDe(partida, bien);
  const pesa = hoy?.pesa ?? mercado.venden.find((x) => x.pais === pais)?.parte ?? 0;
  const unidos = new Set(paisesDeLaAduana(partida, aduanaDe(partida, pais)));
  const [menos, mas] = K.puntos as [number, number];
  const clientes = mercado.compran
    .filter((x) => x.pais !== pais && !unidos.has(x.pais))
    .map((x) => ({ pais: x.pais, n: x.parte * parteDe(pais, x.pais) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, K.cuantos)
    .map(({ pais: id, n }, _, todos) => ({
      pais: id,
      puntos: redondo(
        Math.min(1, 12 * pesa) *
          (menos + (mas - menos) * (n / Math.max(1e-9, todos[0]!.n))) *
          Math.abs(cambia),
        1,
      ),
    }))
    .filter(({ puntos }) => Math.abs(puntos) >= 0.2);
  return {
    no: null,
    pierde,
    parte: pierde / fuera,
    sector:
      -E.sector *
      E.deja *
      cambia *
      (sinLimite / Math.max(1e-9, hay.hace)) *
      repartoDe(pais)[bien].hace,
    precios: -Math.min(E.maximo, enLaCesta(bien) * Math.abs(deCasa)) * Math.sign(cambia),
    mundo: Math.exp(productos.precio.sensible * cambia * pesa) - 1,
    gusto: redondo(gusta, 2),
    clientes: nivel
      ? clientes
      : clientes.map((c) => ({ ...c, puntos: redondo(-0.3 * c.puntos, 1) })),
  };
}

// ── Decidir ──

export interface AccionLimites {
  bien: BienDeSector;
  nivel: NivelLimite;
}
export function decidirLimites(
  partida: Partida,
  pais: string,
  { bien, nivel }: AccionLimites,
  azar?: Azar,
  hasta?: string,
): Acontecimiento | null {
  if (nivel !== 0 && nivel !== 1 && nivel !== 2) return null;
  const p = preverLimite(partida, pais, bien, nivel);
  const estado = partida.paises[pais];
  if (p.no || !conComercio(estado)) return null;
  const { comercio: x } = estado;
  const antes = x.limites?.[bien]?.nivel ?? 0;
  const pesa =
    x.limites?.[bien]?.pesa ??
    mercadoDe(partida, bien).venden.find((y) => y.pais === pais)?.parte ??
    0;
  const otros = { ...x.limites };
  delete otros[bien];
  if (nivel) {
    const corta = redondo((1 - SALE[nivel]!) * fueraDeSuUnion(partida, pais));
    x.limites = {
      ...otros,
      [bien]: {
        nivel,
        corta,
        pesa: redondo(pesa),
        desde: partida.fecha,
        ...(hasta ? { hasta } : {}),
      },
    };
  } else if (Object.keys(otros).length) x.limites = otros;
  else delete x.limites;
  for (const { pais: cliente, puntos } of p.clientes) {
    apuntarEntre(partida, pais, cliente, {
      tipo: puntos < 0 ? 'limite' : 'limiteFuera',
      puntos,
      meses: K.meses,
    });
  }
  const yo = partida.jugador.paisId;
  const hecho = anotar(
    partida,
    pais,
    nivel ? 'limiteExportar' : 'limiteFuera',
    { bien, antes, ahora: nivel, parte: pesa },
    { intensidad: pesa > 0.05 ? 3 : 2, popularidad: pais === yo ? p.gusto : 0 },
  );
  if (azar && pais === yo && nivel > antes) responder(partida, pais, p, azar);
  return hecho;
}
/** Uno de los que más lo notan limita algo que se le compra. */
function responder(partida: Partida, pais: string, p: PrevisionLimite, azar: Azar): void {
  const [parte, meses] = K.responde as [number, number];
  const quien = p.clientes.find(({ puntos }) => puntos <= -3 && azar.probabilidad(parte));
  const estado = quien && partida.paises[quien.pais];
  if (!conComercio(estado)) return;
  const suyo = [...loQueHayDe(partida, quien!.pais, BIENES_QUE_SE_LIMITAN)]
    .filter(([bien]) => !limiteDe(estado, bien))
    .map(([bien, hay]) => ({
      bien: bien as BienDeSector,
      vale:
        hay.sobra *
        precioDeHoy(partida, bien) *
        (loQueHayDe(partida, pais, [bien]).get(bien)?.compra ?? 0),
    }))
    .sort((a, b) => b.vale - a.vale)[0];
  if (!suyo) return;
  const hasta = sumarMeses(partida.fecha, meses);
  decidirLimites(partida, quien!.pais, { bien: suyo.bien, nivel: 1 }, undefined, hasta);
  anotar(
    partida,
    pais,
    'limiteResponde',
    { con: quien!.pais, bien: suyo.bien },
    { intensidad: 3, aviso: true },
  );
}

// ── Cada mes ──

/** Lo que nota un país de sus límites: lo que vende, lo que producen sus sectores y sus precios. */
function notarLimites(partida: Partida, pais: string, estado: ConComercio): void {
  const { comercio: x, economia } = estado;
  if (!x.limites && !x.quedan) return;
  const suyos = Object.entries(x.limites ?? {}) as [BienDeSector, Limite][];
  const hay = loQueHayDe(
    partida,
    pais,
    suyos.map(([b]) => b),
  );
  const pib = Math.max(1, economia.pib);
  let pierde = 0;
  let cesta = 0;
  const sectores: Partial<Record<Rama, number>> = {};
  for (const [bien, { corta }] of suyos) {
    const { sobra = 0, hace = 0 } = hay.get(bien) ?? {};
    const queda = (sobra * corta) / Math.max(0.02, 1 - corta);
    const vale = queda * precioDeHoy(partida, bien);
    pierde += E.pierde * vale;
    cesta += (enLaCesta(bien) * vale) / pib;
    const rama = ramaDe(bien);
    sectores[rama] = redondo(
      (sectores[rama] ?? 0) -
        E.sector * E.deja * (queda / Math.max(1e-9, hace)) * repartoDe(pais)[bien].hace,
      5,
    );
  }
  const vende = Math.max(1, pib * economia.demanda.exportaciones);
  const antes = x.quedan?.cesta ?? 0;
  const cambia = (Math.min(E.maximo, cesta) - antes) / E.meses;
  if (Math.abs(cambia) > 1e-6)
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) - cambia;
  const ahora = redondo(antes + cambia, 6);
  if (!suyos.length && ahora < 1e-5) {
    delete x.quedan;
    return;
  }
  x.quedan = {
    cesta: ahora,
    vende: redondo(Math.log(1 - Math.min(0.6, pierde / (vende + pierde))), 5),
    sectores,
  };
}
/** Los demás países: con una mala cosecha o la comida muy cara, dejan de venderla fuera durante unos meses. */
function losDemas(partida: Partida, fecha: string, azar: Azar): void {
  const yo = partida.jugador.paisId;
  const mes = fecha.slice(0, 7);
  const poner = (pais: string, bien: BienDeSector, nivel: 1 | 2, meses: number): void => {
    const estado = partida.paises[pais];
    if (pais === yo || !conComercio(estado) || limiteDe(estado, bien)) return;
    const hasta = sumarMeses(fecha, meses);
    if (!decidirLimites(partida, pais, { bien, nivel }, undefined, hasta)) return;
    avisarSiLoCompra(partida, pais, bien);
  };
  if (partida.opciones.eventosHistoricos) {
    for (const h of config.historicos) {
      if (h.fecha === mes) poner(h.pais, h.bien as BienDeSector, h.nivel as 1 | 2, h.meses);
    }
  }
  const [min, max] = A.meses as [number, number];
  const dura = (): number => min + Math.floor((max - min + 1) * azar.siguiente());
  const [desde, suerte] = A.cosecha as [number, number];
  for (const g of partida.mercado?.golpes ?? []) {
    if (g.desde.slice(0, 7) !== mes || g.parte > desde || g.pesa < A.minimo) continue;
    if (!azar.probabilidad(suerte) || !loHaria(partida.paises[g.pais], g.bien)) continue;
    poner(g.pais, g.bien, azar.probabilidad(0.4) ? 2 : 1, dura());
  }
  const [caro, cada] = A.caro as [number, number];
  for (const bien of A.basicos as BienDeSector[]) {
    if (cambiaEn(partida, bien) < caro) continue;
    for (const { pais, parte } of mercadoDe(partida, bien).venden.slice(0, 20)) {
      if (parte < A.minimo || !azar.probabilidad(cada)) continue;
      if (loHaria(partida.paises[pais], bien)) poner(pais, bien, 1, dura());
    }
  }
}
/** Solo lo hacen con la comida básica los países en los que comer pesa mucho en lo que gana cada familia. */
function loHaria(estado: EstadoPais | undefined, bien: Bien): boolean {
  if (!A.basicos.includes(bien) || !conComercio(estado) || !estado.presupuesto) return false;
  const { economia, presupuesto } = estado;
  return economia.pib / Math.max(1, habitantesDe({ economia, presupuesto })) <= A.renta;
}
/** El jugador se entera si es algo que su país compra fuera y el otro vende mucho. */
function avisarSiLoCompra(partida: Partida, con: string, bien: BienDeSector): void {
  const yo = partida.jugador.paisId;
  const l = limiteDe(partida.paises[con] as ConComercio, bien);
  const hay = loQueHayDe(partida, yo, [bien]).get(bien);
  if (!l || !hay || l.pesa < A.avisa || hay.compra < hay.sobra) return;
  anotar(
    partida,
    yo,
    'limiteAjeno',
    { con, bien, ahora: l.nivel, parte: l.pesa },
    { intensidad: 2, aviso: true },
  );
}
export const sistemaLimites: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    losDemas(partida, fecha, azar);
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conComercio(estado)) continue;
      for (const [bien, l] of Object.entries(estado.comercio.limites ?? {})) {
        if (l.hasta && l.hasta <= fecha)
          decidirLimites(partida, pais, { bien: bien as BienDeSector, nivel: 0 });
      }
      notarLimites(partida, pais, estado);
    }
  }
};
