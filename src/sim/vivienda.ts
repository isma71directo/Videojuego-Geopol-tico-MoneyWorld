/**
 * La vivienda (Fase 49, GDD 6.5 bis): cuántas viviendas hay en cada región, cuántos hogares las buscan, lo que cuesta
 * el alquiler y las personas sin hogar. Cada mes:
 *
 * - **Los hogares crecen** con los habitantes y porque cada vez vive menos gente en cada uno.
 * - **Las empresas construyen** donde faltan viviendas y donde sube el precio, si los bancos prestan. Casi nunca llegan
 *   a tiempo: donde llega mucha gente, faltan.
 * - **El alquiler sube donde faltan.** Con él se nota todo lo demás: los inquilinos se enfadan y compran menos, nacen
 *   menos hijos, la gente se va a otras regiones y hay más personas sin hogar.
 * - **Los pisos turísticos** quitan viviendas y dan dinero a los comercios y a la hostelería.
 *
 * El precio de compra de todo el país está en src/sim/banca.ts, con sus burbujas; aquí se le suma lo que falta de
 * vivienda. Lo que se decide está en src/sim/decidir-vivienda.ts. Motor puro, sin interfaz; los parámetros, en
 * config/vivienda.json, y lo de 2010, en config/vivienda-2010.json.
 */
import config from './config/vivienda.json';
import { habitantes } from './demografia';
import { moverSectores, pibNominal } from './economia';
import { paisDe, zonasDe, type EstadoConInfra, type InfraCompleta } from './infraestructuras';
import type { EstadoPais, Partida } from './partida';
import { partesDe, media } from './telecom';
import { regionesDeVivienda, viviendaDe2010, type RegionVivienda } from './vivienda-2010';

const A = config.alquiler;
const B = config.construyen;
const L = config.limite;
const Y = config.ayuda;
const T = config.turisticas;
const P = config.publicas;
const H = config.techo;
const E = config.efectos;

/** Los niveles del límite al alquiler, de las ayudas, del límite a los pisos turísticos y de los permisos. */
export type NivelVivienda = 0 | 1 | 2 | 3;
export type Techo = keyof typeof H.niveles;
export const TECHOS: readonly Techo[] = ['nada', 'albergues', 'vivienda'];

export interface Vivienda {
  /** Las viviendas de particulares de cada región. (Las públicas están en las infraestructuras.) */
  casas: number[];
  /** La parte de los ingresos que se va en el alquiler en cada región. */
  alquiler: number[];
  /** Habitantes por hogar. */
  hogar: number;
  /** La parte de las viviendas de particulares que son pisos turísticos, y la de alquiler que han retirado. */
  turisticas: number;
  retiradas: number;
  sinHogar: number;
  limite?: NivelVivienda;
  ayuda?: NivelVivienda;
  turismo?: NivelVivienda;
  suelo?: NivelVivienda;
  techo: Techo;
  /** Cómo estaba en 2010. */
  base: { paro: number; alquiler: number; faltan: number; burbuja?: number };
  /** Lo que construyen las empresas al año, y lo que cuesta todo al Estado (dólares). */
  construyen: number;
  gasto?: number;
  /** Lo que ha cambiado ya la producción, el comercio, la construcción y el precio de compra. */
  puesto: [todo: number, comercio: number, construccion: number, precio: number];
  /** Lo que multiplica los hijos por mujer, y lo que suma al malestar. */
  hijos?: number;
  malestar?: number;
}
export type ConVivienda = InfraCompleta & {
  vivienda: Vivienda;
  banca?: EstadoPais['banca'];
};
export const conVivienda = <V extends EstadoConInfra & { vivienda?: Vivienda }>(
  estado: V | undefined,
): estado is V & ConVivienda =>
  !!(
    estado?.vivienda &&
    estado.economia &&
    estado.presupuesto &&
    estado.demografia &&
    estado.infraestructuras?.redes.viviendas
  );

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const cifras = (n: number): number => Math.round(1e5 * n) / 1e5 || 0;

const de2010 = (estado: ConVivienda): RegionVivienda[] => {
  const zonas = zonasDe(estado);
  return regionesDeVivienda(paisDe(estado, zonas), zonas);
};
export const datosDe2010 = (estado: ConVivienda) => viviendaDe2010(paisDe(estado, zonasDe(estado)));

// ── Las viviendas ──

/** La parte de las viviendas vacías que saca al mercado el recargo que haya. */
export function vaciasQueSalen({ presupuesto }: Pick<ConVivienda, 'presupuesto'>): number {
  const { maximo, mitad } = config.vacias;
  const recargo = presupuesto.impuestos.activos.viviendasVacias
    ? (presupuesto.impuestos.simples.viviendasVacias ?? 0)
    : 0;
  return recargo > 0 ? (maximo * recargo) / (recargo + mitad) : 0;
}
/** Las viviendas en las que se puede vivir en cada región. */
export function disponibles(estado: ConVivienda): number[] {
  const { vivienda: v, infraestructuras: i } = estado;
  const d = datosDe2010(estado);
  const vacias = d.vacias * (1 - vaciasQueSalen(estado));
  return de2010(estado).map(
    (r, k) =>
      v.casas[k]! * Math.max(0.2, 1 - vacias - v.turisticas * r.turisticas - v.retiradas) +
      (i.redes.viviendas.cap[k] ?? 0),
  );
}
/** Los hogares de cada región. */
export function hogaresDe(estado: ConVivienda): number[] {
  const gente = habitantes(estado.demografia);
  return partesDe(estado).map((p) => (p * gente) / estado.vivienda.hogar);
}

// ── El alquiler ──

/** Lo que cambia el alquiler lo que se decide, que se nota enseguida. */
export const porLasNormas = ({ limite = 0, ayuda = 0 }: Pick<Vivienda, 'limite' | 'ayuda'>) =>
  (1 - L.baja[limite]!) * (1 + Y.sube[ayuda]!);
/** El alquiler al que va cada región (parte de los ingresos), con lo que hay hoy. */
const burbujaDe = ({ vivienda: b }: NonNullable<ConVivienda['banca']>): number =>
  entre(b.precio / Math.max(0.05, b.justo), 0.5, 2);
export function alquilerPrevisto(estado: ConVivienda, faltan = faltanPorRegion(estado)): number[] {
  const { vivienda: v, economia, banca } = estado;
  // (Una burbuja de precios también encarece el alquiler.)
  const burbuja = banca ? burbujaDe(banca) / (v.base.burbuja ?? 1) : 1;
  const [min, max] = A.limites as [number, number];
  const pais =
    burbuja ** A.burbuja *
    (1 + A.paro * Math.max(-0.05, economia.paro - v.base.paro)) *
    porLasNormas(v);
  return de2010(estado).map(
    (r, k) => r.alquiler * entre(Math.exp(A.falta * (faltan[k]! - r.faltan)) * pais, min, max),
  );
}
/** Los hogares por vivienda disponible de cada región (más de 1, faltan). */
export function faltanPorRegion(estado: ConVivienda): number[] {
  const hay = disponibles(estado);
  return hogaresDe(estado).map((n, k) => entre(n / Math.max(1, hay[k]!), 0.5, 2));
}
/** Lo que ingresa un hogar normal de cada región al año (dólares de hoy). */
export function ingresosPorHogar(estado: ConVivienda): number[] {
  const { economia, demografia, territorio, vivienda } = estado;
  const uno = (pibNominal(economia) / Math.max(1, habitantes(demografia))) * vivienda.hogar;
  const rentas = territorio ? Object.values(territorio.regiones).map((r) => r.renta) : [1];
  // (Donde se produce mucho más, los hogares ingresan más, pero no tanto.)
  return rentas.map((r) => A.dinero * uno * r ** 0.75);
}
/** Lo que cuesta comprar una vivienda normal en cada región (dólares de hoy). */
export function preciosDeCompra(estado: ConVivienda, faltan = faltanPorRegion(estado)): number[] {
  const { economia, banca, vivienda: v } = estado;
  const anios = A.compra[economia.nivelRenta];
  const pais = datosDe2010(estado).alquiler;
  const [, , , puesto] = v.puesto;
  // (Lo que falta en todo el país ya está en el precio de la banca.)
  const mas = banca ? banca.vivienda.precio / (1 + puesto) : 1;
  const ingresos = ingresosPorHogar(estado);
  const crece = economia.pib / Math.max(1, habitantes(estado.demografia)) / rentaDe2010(estado);
  return de2010(estado).map(
    (r, k) =>
      ((ingresos[k]! * anios * mas) / Math.max(0.5, crece)) *
      (r.alquiler / pais) ** 1.4 *
      Math.exp(A.compraFalta * (faltan[k]! - r.faltan)),
  );
}
const rentaDe2010 = ({ infraestructuras: i, demografia, presupuesto }: ConVivienda): number =>
  // (Se anotó por persona que trabaja o busca trabajo: src/sim/infraestructuras.ts.)
  (i.base.viviendas.renta * presupuesto.activos) / Math.max(1, habitantes(demografia));

/** La parte de sus ingresos que ponen los inquilinos de todo el país, con lo que paga el Estado por algunos. */
export function pesoDelAlquiler(estado: ConVivienda, alquiler = estado.vivienda.alquiler): number {
  const { vivienda: v } = estado;
  return media(partesDe(estado), alquiler) * (1 - Y.paga[v.ayuda ?? 0]! * Y.quienes);
}
/** Lo que pagan de más (o de menos) que en 2010, en tanto por uno de sus ingresos. */
export const pagaDeMas = (estado: ConVivienda): number =>
  pesoDelAlquiler(estado) - estado.vivienda.base.alquiler;
/** La parte de los hogares que viven de alquiler: donde sube, más, porque no se puede comprar. */
export const losQueAlquilan = (estado: ConVivienda): number => datosDe2010(estado).alquilan;
/** Los que duermen en la calle: los que no tienen cama en un albergue ni vivienda. */
export const enLaCalle = ({ techo, sinHogar }: Pick<Vivienda, 'techo' | 'sinHogar'>): number =>
  Math.round(sinHogar * (1 - H.niveles[techo].camas));
/** Las personas sin hogar a las que se va, sin lo que haga el Estado por ellas. */
export function sinHogarPrevisto(estado: ConVivienda): number {
  const { vivienda: v, economia, demografia } = estado;
  const [min, max] = H.limites as [number, number];
  const veces = Math.exp(
    (H.alquiler * pagaDeMas(estado)) / Math.max(0.05, v.base.alquiler) +
      H.paro * (economia.paro - v.base.paro),
  );
  return datosDe2010(estado).sinHogar * habitantes(demografia) * entre(veces, min, max);
}

/** Cómo está la vivienda de cada región, en el orden de las del país. */
export interface ViviendaRegion {
  region: string;
  parte: number;
  /** Las viviendas en las que se puede vivir, los hogares y las que faltan (negativo, sobran). */
  hay: number;
  hogares: number;
  faltan: number;
  publicas: number;
  /** La parte de los ingresos que se va en el alquiler, hoy, en 2010 y a la que va. */
  alquiler: number;
  de2010: number;
  hasta: number;
  /** Lo que cuesta al mes el alquiler y lo que cuesta comprar (dólares). */
  alMes: number;
  compra: number;
}
export function viviendaPorRegiones(estado: ConVivienda): ViviendaRegion[] {
  const { vivienda: v, infraestructuras: i } = estado;
  const partes = partesDe(estado);
  const hay = disponibles(estado);
  const hogares = hogaresDe(estado);
  const faltan = faltanPorRegion(estado);
  const hasta = alquilerPrevisto(estado, faltan);
  const ingresos = ingresosPorHogar(estado);
  const compra = preciosDeCompra(estado, faltan);
  const antes = de2010(estado);
  return zonasDe(estado).map((region, k) => ({
    region,
    parte: partes[k]!,
    hay: hay[k]!,
    hogares: hogares[k]!,
    faltan: hogares[k]! - hay[k]!,
    publicas: i.redes.viviendas.cap[k] ?? 0,
    alquiler: v.alquiler[k]!,
    de2010: antes[k]!.alquiler,
    hasta: hasta[k]!,
    alMes: (v.alquiler[k]! * ingresos[k]!) / 12,
    compra: compra[k]!,
  }));
}

// ── Empezar ──

/** Pone la vivienda en los países que aún no la tienen: al empezar una partida o al cargar una de antes. */
export function ponerVivienda({ paises }: Pick<Partida, 'paises'>): void {
  for (const [pais, estado] of Object.entries(paises)) {
    if (estado.vivienda || !estado.economia || !estado.presupuesto || !estado.demografia) continue;
    if (!estado.infraestructuras) continue;
    const d = viviendaDe2010(pais);
    const suyas = regionesDeVivienda(pais, zonasDe(estado));
    const vivienda: Vivienda = {
      casas: [],
      alquiler: suyas.map((r) => cifras(r.alquiler)),
      hogar: d.hogar,
      turisticas: d.turisticas,
      retiradas: 0,
      sinHogar: Math.round(d.sinHogar * habitantes(estado.demografia)),
      techo: 'nada',
      base: { paro: cifras(estado.economia.paro), alquiler: 0, faltan: 0 },
      construyen: 0,
      puesto: [0, 0, 0, 0],
    };
    estado.vivienda = vivienda;
    const suyo = estado as unknown as ConVivienda;
    // (Las que hacen falta para que haya lo de 2010 con los habitantes de hoy: importa al cargar una partida de antes.)
    const publicas = suyo.infraestructuras.redes.viviendas.cap;
    vivienda.casas = hogaresDe(suyo).map((n, k) => {
      const r = suyas[k]!;
      const libres = 1 - d.vacias * (1 - vaciasQueSalen(suyo)) - d.turisticas * r.turisticas;
      return Math.round(Math.max(1, n / r.faltan - (publicas[k] ?? 0)) / libres);
    });
    const partes = partesDe(suyo);
    vivienda.base.alquiler = cifras(media(partes, vivienda.alquiler));
    if (suyo.banca) vivienda.base.burbuja = cifras(burbujaDe(suyo.banca));
    vivienda.base.faltan = cifras(media(partes, faltanPorRegion(suyo)));
    vivienda.construyen = Math.round(suma(loQueConstruyen(suyo)));
  }
}

// ── Cada mes ──

/** Las viviendas que hacen las empresas al año en cada región. */
export function loQueConstruyen(estado: ConVivienda, faltan = faltanPorRegion(estado)): number[] {
  const { vivienda: v, banca, economia, demografia, infraestructuras: i } = estado;
  const { nacimientos, muertes, llegadas, salidas } = demografia.alAnio;
  const crece =
    (nacimientos - muertes + llegadas - salidas) / Math.max(1, habitantes(demografia)) +
    config.hogares.menguan;
  const { ritmo = 0 } = banca?.vivienda ?? {};
  const credito = economia.credito?.oferta ?? 0;
  const [min, max] = B.limites as [number, number];
  const publicas = i.redes.viviendas;
  return de2010(estado).map((r, k) => {
    const parte = entre(
      (B.repone +
        B.sigue * crece +
        B.falta * (faltan[k]! - r.faltan) +
        B.precio * entre(ritmo, -0.12, 0.12)) *
        entre(1 + B.credito * credito, 0.5, 1.4) *
        L.construye[v.limite ?? 0]! *
        config.suelo.construye[v.suelo ?? 0]!,
      min,
      max,
    );
    // (Donde el Estado acaba de construir muchas, las empresas hacen menos.)
    const suyas = Math.max(0, publicas.propias?.[k] ?? 0) / Math.max(1, v.casas[k]!);
    const todas = v.casas[k]! + (publicas.cap[k] ?? 0);
    return todas * parte * (1 - Math.min(0.5, P.quitan * 10 * suyas));
  });
}

/** Lo que cuesta al Estado al año (dólares de hoy; negativo, lo que ingresa), por partes. */
export function gastoDeVivienda(
  estado: ConVivienda,
): Record<'ayudas' | 'techo' | 'alquileres', number> {
  const { vivienda: v, infraestructuras: i, economia, demografia } = estado;
  const ingresos = ingresosPorHogar(estado);
  const hogares = hogaresDe(estado);
  const inquilinos = losQueAlquilan(estado);
  const alquileres = suma(hogares.map((n, k) => n * ingresos[k]! * v.alquiler[k]!));
  const uno = pibNominal(economia) / Math.max(1, habitantes(demografia));
  const { camas, salen, cuesta } = H.niveles[v.techo];
  const atiende = v.sinHogar * (v.techo === 'nada' ? 0 : camas - H.niveles.nada.camas + 2 * salen);
  const propias = i.redes.viviendas.propias ?? [];
  return {
    // (Los que ganan menos pagan también un alquiler más bajo.)
    ayudas: Y.paga[v.ayuda ?? 0]! * Y.quienes * inquilinos * alquileres * 0.6,
    techo: atiende * cuesta * uno,
    alquileres: -suma(propias.map((n, k) => n * ingresos[k]! * v.alquiler[k]! * P.renta * 0.6)),
  };
}
export function apuntarGastoVivienda(estado: ConVivienda): void {
  const gasto = Math.round(suma(Object.values(gastoDeVivienda(estado))));
  if (gasto) {
    estado.vivienda.gasto = gasto;
    estado.presupuesto.transversales.vivienda = gasto;
  } else {
    delete estado.vivienda.gasto;
    delete estado.presupuesto.transversales.vivienda;
  }
}

/** Lo que se nota de lo que pagan de más los inquilinos: más, cuantos más son; con un máximo a cada lado. */
const seNota = (estado: ConVivienda, [cuanto, tope]: readonly number[]): number =>
  entre(
    cuanto! * pagaDeMas(estado) * Math.min(1.4, losQueAlquilan(estado) / E.peso),
    -tope!,
    tope!,
  );
/** Los puntos de popularidad que da o quita la vivienda en un mes. */
export function popularidadPorVivienda(estado: ConVivienda): number {
  const { vivienda: v, demografia } = estado;
  const antes = datosDe2010(estado).sinHogar * (1 - H.niveles.nada.camas);
  const calle = enLaCalle(v) / Math.max(1, habitantes(demografia)) / Math.max(1e-6, antes) - 1;
  const [cuanto, tope] = E.calle as [number, number];
  return -seNota(estado, E.popularidad) - entre(cuanto * calle, -tope, tope);
}
/** Lo que atrae cada región por el alquiler, frente a 2010: donde ha subido más que en el resto, menos. */
function atraen(estado: ConVivienda): number[] {
  const antes = de2010(estado);
  const sube = estado.vivienda.alquiler.map((n, k) => Math.log(n / antes[k]!.alquiler));
  const pais = media(partesDe(estado), sube);
  return sube.map((n) => entre(-E.region * (n - pais), -0.25, 0.25));
}

const ritmoDelTurismo = (nivel: NivelVivienda, fecha: string): number =>
  Number(fecha.slice(0, 4)) >= T.desde || T.crecen[nivel]! < 0 ? T.crecen[nivel]! : 0;

/** Pasa un mes en la vivienda de un país. */
export function mesDeVivienda(estado: ConVivienda, fecha: string): void {
  const { vivienda: v, economia, presupuesto, banca } = estado;
  const d = datosDe2010(estado);
  const partes = partesDe(estado);
  v.hogar = cifras(Math.max(config.hogares.minimo, v.hogar * (1 - config.hogares.menguan / 12)));
  // Las viviendas.
  const hacen = loQueConstruyen(estado);
  v.casas = v.casas.map((n, k) => Math.round(n + (hacen[k]! - B.caen * n) / 12));
  v.construyen = Math.round(suma(hacen));
  v.turisticas = cifras(
    entre(
      v.turisticas * (1 + ritmoDelTurismo(v.turismo ?? 0, fecha)) ** (1 / 12),
      T.minimo * d.turisticas,
      T.maximo * d.turisticas,
    ),
  );
  const retiran = L.retira[v.limite ?? 0]! * d.alquilan * 0.5;
  v.retiradas = cifras(v.retiradas + ((retiran - v.retiradas) * L.alAnio) / 12);
  // El alquiler.
  const faltan = faltanPorRegion(estado);
  const meta = alquilerPrevisto(estado, faltan);
  v.alquiler = v.alquiler.map((n, k) => cifras(n + (meta[k]! - n) / A.meses));
  // Las personas sin hogar. (Las que salen de la calle con una vivienda no vuelven a ella.)
  const { salen } = H.niveles[v.techo];
  const van = sinHogarPrevisto(estado);
  v.sinHogar = Math.round(v.sinHogar + (van - v.sinHogar) / H.meses - (v.sinHogar * salen) / 4);
  apuntarGastoVivienda(estado);
  // El precio de compra de todo el país: lo que falta de vivienda no es una burbuja.
  const [todo, comercio, construccion, precio] = v.puesto;
  const sube = cifras(Math.exp(config.precio * (media(partes, faltan) - v.base.faltan)) - 1);
  if (banca && sube !== precio) {
    const veces = (1 + sube) / (1 + precio);
    banca.vivienda.precio *= veces;
    banca.vivienda.justo *= veces;
  }
  // Lo que nota la economía.
  const nuevo: Vivienda['puesto'] = [
    cifras(todo + (-seNota(estado, E.produccion) - todo) / 12),
    cifras(T.da * (v.turisticas - turisticasSinLimite(d.turisticas, fecha))),
    cifras(
      E.construccion *
        (L.construye[v.limite ?? 0]! * config.suelo.construye[v.suelo ?? 0]! - 1) *
        0.3,
    ),
    sube,
  ];
  nuevo[2] = cifras(construccion + (nuevo[2] - construccion) / 8);
  if (nuevo[0] !== todo || nuevo[1] !== comercio || nuevo[2] !== construccion) {
    moverSectores(
      economia,
      (s) =>
        ((1 + nuevo[0]) / (1 + todo)) *
        (s === 'comercio' ? (1 + nuevo[1]) / (1 + comercio) : 1) *
        (s === 'construccion' ? (1 + nuevo[2]) / (1 + construccion) : 1),
    );
  }
  v.puesto = nuevo;
  // Lo que notan los servicios y la desigualdad.
  if (presupuesto.servicios) {
    const puntos: Partial<Record<'vivienda' | 'medioambiente', number>> = {};
    const suyos = -Math.round(10 * seNota(estado, E.servicio)) / 10;
    if (suyos) puntos.vivienda = suyos;
    const ambiente = config.suelo.ambiente[v.suelo ?? 0]!;
    if (ambiente) puntos.medioambiente = ambiente;
    if (Object.keys(puntos).length > 0) presupuesto.servicios.casas = puntos;
    else delete presupuesto.servicios.casas;
  }
  if (presupuesto.efectos) presupuesto.efectos.vivienda = cifras(seNota(estado, E.gini));
  // Los hijos, las protestas y las regiones a las que se va la gente.
  v.hijos = cifras(1 - seNota(estado, E.hijos));
  v.malestar = cifras(Math.max(0, seNota(estado, E.malestar)));
  if (estado.territorio) {
    const zonas = zonasDe(estado);
    estado.territorio.casas = Object.fromEntries(
      atraen(estado).map((n, k) => [zonas[k]!, cifras(n)]),
    );
  }
}
/** Los pisos turísticos que habría sin límites: lo que ya se cuenta en el crecimiento normal. */
const turisticasSinLimite = (en2010: number, fecha: string): number => {
  const anios = Math.max(0, Number(fecha.slice(0, 4)) + Number(fecha.slice(5, 7)) / 12 - T.desde);
  return en2010 * Math.min(T.maximo, (1 + T.crecen[0]!) ** anios);
};

// ── La vivienda pública ──

/** Las viviendas de una promoción: más grandes, en un país más grande. */
export function viviendasDeUna(estado: ConVivienda): number {
  const total = suma(estado.vivienda.casas) * 4e-5;
  const orden = 10 ** Math.floor(Math.log10(Math.max(10, total)));
  return Math.max(10, orden * Math.max(1, Math.round(total / orden)));
}
/** Las promociones que se pueden pedir de una vez en una región. */
export function maximoDeViviendas(estado: ConVivienda, region: string): number {
  const k = zonasDe(estado).indexOf(region);
  const caben = (P.deUna * (estado.vivienda.casas[k] ?? 0)) / viviendasDeUna(estado);
  return Math.max(1, Math.round(caben));
}
/** Los puntos de popularidad de unas viviendas públicas: más, donde el alquiler pesa más. */
export function gustoDeViviendas(
  estado: ConVivienda,
  region: string,
  cuantas: number,
): [number, number] {
  const k = Math.max(0, zonasDe(estado).indexOf(region));
  const parte = partesDe(estado)[k] ?? 0;
  const caben = cuantas / Math.max(1, P.deUna * estado.vivienda.casas[k]!);
  const cuenta =
    Math.sqrt(parte) * Math.sqrt(caben) * entre(estado.vivienda.alquiler[k]! / 0.27, 0.6, 1.7);
  const con = (n: number): number => Math.round(10 * n * cuenta) / 10 || 0;
  return [con(P.gusta[0]!), con(P.gusta[1]!)];
}
/** Lo que se saca vendiendo una parte de las viviendas públicas de una región. */
export function condicionesDeVenta(
  estado: ConVivienda,
  region: string,
  parte: number,
): { cuantas: number; ingreso: number; popularidad: number } {
  const k = zonasDe(estado).indexOf(region);
  const hay = estado.infraestructuras.redes.viviendas.cap[k] ?? 0;
  const cuantas = Math.round(hay * entre(parte || 0, 0, P.maximo));
  const compra = preciosDeCompra(estado)[k] ?? 0;
  const de = cuantas / Math.max(1, hogaresDe(estado)[k] ?? 1);
  return {
    cuantas,
    ingreso: Math.round(cuantas * compra * P.vende),
    // (A quien la compra le gusta; a quien esperaba una, no.)
    popularidad:
      Math.round(
        10 * P.popularidad * Math.sqrt(partesDe(estado)[k] ?? 0) * (de > 0.01 ? 1 - 25 * de : 0.5),
      ) / 10 || 0,
  };
}
/** El alquiler al que irá una región con más viviendas públicas (o con menos, si se cierran). */
export function trasViviendasPublicas(
  estado: ConVivienda,
  region: string,
  cuantas: number,
): [antes: number, despues: number] {
  const k = Math.max(0, zonasDe(estado).indexOf(region));
  const { infraestructuras: i } = estado;
  const red = i.redes.viviendas;
  const cap = red.cap.map((n, j) => (j === k ? Math.max(0, n + cuantas) : n));
  const despues: ConVivienda = {
    ...estado,
    infraestructuras: { ...i, redes: { ...i.redes, viviendas: { ...red, cap } } },
  };
  return [alquilerPrevisto(estado)[k]!, alquilerPrevisto(despues)[k]!];
}
