/**
 * Lo que se decide sobre quién explota los recursos (tarea f51-t2): de quién son las empresas, la parte que cobra el
 * Estado, no dejar vender un mineral fuera y guardar una reserva. Con lo que cuesta, lo que pasa después y lo que hacen
 * los demás países. Las cuentas están en src/sim/explotacion.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { conCombustibles } from './combustibles';
import { COMBUSTIBLES } from './combustibles-2010';
import config from './config/explotacion.json';
import { anotarDecision, tutelado, type TipoDecision } from './decisiones-ia';
import type { HechoRecursos } from './decidir-recursos';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  animaDe,
  cobraDeMas,
  explotablesDe,
  explotaEn2010,
  explotaHoy,
  faltaDe,
  ingresaDeMas,
  loQueQuita,
  moverFabricas,
  moverReservas,
  pesaEnElPais,
  QUIENES,
  seQueda,
  valenLasEmpresas,
  valorAlAnio,
  type Explota,
  type Explotable,
  type Quien,
} from './explotacion';
import { loQueGasta, quienVende, vetado, type MercadoDeMinerales } from './mercado-recursos';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import { apuntarGastoRecursos, concienciaDe, conRecursos, type ConRecursos } from './recursos';
import { esMineral, MINERALES, mundoEn2010, valeEn2010, type Mineral } from './recursos-2010';

const O = config.opinion;
const X = config.empresa;
const C = config.conflicto;
const V = config.veto;
const G = config.reserva;
const I = config.ia;
const A = config.avisos;

export type AccionExplotacion =
  /** Cambia de quién son las empresas. `paga`: si al pasar al Estado se paga lo que valen. */
  | { empresa: { que: Explotable; quien: Quien; paga?: boolean } }
  /** La parte que cobra el Estado (0 a 1). */
  | { cobra: { que: Explotable; parte: number } }
  /** No dejar vender fuera un mineral, o volver a dejarlo. */
  | { veto: { que: Mineral; si: boolean } }
  /** Los meses de gasto que se guardan en la reserva. */
  | { guarda: { que: Mineral; meses: number } };
export const esDeExplotacion = (accion: object): accion is AccionExplotacion =>
  'empresa' in accion || 'cobra' in accion || 'veto' in accion || 'guarda' in accion;

type EstadoX = EstadoPais & ConRecursos;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
type Mundo = Pick<Partida, 'minerales' | 'combustibles'>;
/** Lo que vale lo que saca al año, al precio de hoy (dólares de 2010). */
export const valorHoy = (estado: ConRecursos, que: Explotable, mundo: Mundo): number =>
  valorAlAnio(estado, que, mundo.minerales, mundo.combustibles?.precio);

// ── De quién son las empresas ──

export type ImpedimentoEmpresa = 'igual' | 'pronto' | 'conflicto' | 'sinNada';
export function impedimentoEmpresa(
  estado: ConRecursos,
  pais: string,
  que: Explotable,
  quien: Quien,
  fecha: string,
): ImpedimentoEmpresa | null {
  if (!explotablesDe(estado).includes(que)) return 'sinNada';
  const hoy = explotaHoy(estado, pais, que);
  if (hoy.quien === quien) return 'igual';
  if (hoy.desde && fecha < sumarMeses(hoy.desde, X.espera)) return 'pronto';
  // (Con el conflicto abierto, ninguna empresa de fuera se fía.)
  return quien === 'fuera' && estado.recursos.explotacion?.conflicto?.[que] ? 'conflicto' : null;
}
export interface CondicionesEmpresa {
  /** Lo que valen las empresas (dólares de hoy), y lo que paga el Estado (negativo, lo que cobra por venderlas). */
  valen: number;
  coste: number;
  /** Los meses en que se paga. */
  meses: number;
  /** La parte que cobraría el Estado, y lo que ingresa de más al año (dólares de hoy). */
  cobra: number;
  alAnio: number;
  /** Lo que cambia al año lo que se saca. */
  anima: number;
  /** Lo que se queda en el país de más al año (dólares de hoy). */
  queda: number;
  popularidad: number;
  /** Los puntos que sube la prima de riesgo, y si los demás países compran menos. */
  prima: number;
  enfado: number;
}
export function condicionesDeEmpresa(
  estado: ConRecursos,
  pais: string,
  que: Explotable,
  quien: Quien,
  paga: boolean,
  mundo: Mundo,
): CondicionesEmpresa {
  const valor = valorHoy(estado, que, mundo);
  const { nivelPrecios } = estado.economia;
  const hoy = explotaHoy(estado, pais, que);
  const normal = config.normal[esMineral(que) ? 'mineral' : 'combustible'];
  // (Lo que se cobraba de más o de menos de lo normal se conserva.)
  const cobra = entre(redondo(hoy.cobra - normal[hoy.quien] + normal[quien]), 0, config.maximo);
  const nuevo: Explota = { quien, cobra };
  const valen = valenLasEmpresas(estado, que, valor, hoy.cobra);
  const pesa = pesaEnElPais(estado, valor);
  const rico = Math.min(1, concienciaDe(estado));
  const alEstado = quien === 'estado';
  const delEstado = hoy.quien === 'estado';
  const sinPagar = alEstado && !paga;
  const popularidad =
    Math.sqrt(pesa) *
    (alEstado
      ? // (En los países ricos gusta menos, y quitarlo sin pagar, menos aún.)
        O.estado * (1.1 - 0.7 * rico) * (hoy.quien === 'fuera' ? 1.2 : 0.7) -
        (sinPagar ? 2.6 * rico - 0.8 * (1 - rico) : 0)
      : (delEstado ? O.vender : 0) +
        (quien === 'fuera' ? O.fuera : hoy.quien === 'fuera' ? O.pais : 0));
  return {
    valen,
    coste: alEstado ? (paga ? valen : 0) : delEstado ? -Math.round(valen * X.vender[quien]) : 0,
    meses: alEstado && paga ? X.plazo : 0,
    cobra,
    alAnio: Math.round(
      (cobraDeMas(estado, pais, que, valor, nuevo) - cobraDeMas(estado, pais, que, valor)) *
        nivelPrecios,
    ),
    anima: animaDe(estado, pais, que, nuevo) - animaDe(estado, pais, que),
    queda: Math.round(
      (seQueda(estado, pais, que, valor, nuevo) - seQueda(estado, pais, que, valor)) * nivelPrecios,
    ),
    popularidad: decimas(popularidad),
    prima: decimas(
      Math.sqrt(pesa) *
        (sinPagar
          ? C.prima * (hoy.quien === 'fuera' ? 1 : 0.6)
          : alEstado
            ? C.pagando
            : hoy.quien === 'fuera' && quien === 'pais'
              ? C.reservar
              : 0),
    ),
    enfado: sinPagar && hoy.quien === 'fuera' ? decimas(C.enfado * Math.sqrt(pesa)) : 0,
  };
}
const redondo = (n: number): number => Math.round(1000 * n) / 1000;
function ponerExplota(estado: ConRecursos, pais: string, que: Explotable, nuevo: Explota): void {
  const suya = (estado.recursos.explotacion ??= {});
  const era = explotaEn2010(estado, pais, que);
  if (!nuevo.desde && nuevo.quien === era.quien && nuevo.cobra === era.cobra) {
    delete suya.de?.[que];
    if (suya.de && Object.keys(suya.de).length === 0) delete suya.de;
  } else (suya.de ??= {})[que] = nuevo;
}
function enfadar(estado: ConRecursos, parte: number, meses: number, fecha: string): void {
  if (!(parte > 0)) return;
  const suya = (estado.recursos.explotacion ??= {});
  suya.enfado = {
    parte: Math.min(1, redondo((suya.enfado?.parte ?? 0) + parte)),
    hasta: sumarMeses(fecha, meses),
  };
}
/** Lo que cambia enseguida al decidir: lo que cobra el Estado y el presupuesto. */
function apuntar(estado: ConRecursos, pais: string, partida: Mundo): void {
  const suya = estado.recursos.explotacion;
  if (suya) {
    const n = Math.round(
      ingresaDeMas(estado, pais, partida.minerales, partida.combustibles?.precio),
    );
    if (n) suya.ingresa = n;
    else delete suya.ingresa;
  }
  if (conCombustibles(estado)) {
    for (const que of COMBUSTIBLES) {
      const c = estado.energia.combustibles[que];
      const anima = animaDe(estado, pais, que);
      if (anima) c.anima = Number(anima.toPrecision(4));
      else delete c.anima;
    }
  }
  apuntarGastoRecursos(estado, partida.minerales?.precio);
}
function cambiarEmpresa(
  partida: Partida,
  pais: string,
  estado: EstadoX,
  { que, quien, paga = false }: { que: Explotable; quien: Quien; paga?: boolean },
  fecha: string,
): Acontecimiento | null {
  if (!QUIENES.includes(quien) || impedimentoEmpresa(estado, pais, que, quien, fecha)) return null;
  const c = condicionesDeEmpresa(estado, pais, que, quien, paga, partida);
  const antes = explotaHoy(estado, pais, que);
  ponerExplota(estado, pais, que, { quien, cobra: c.cobra, desde: fecha });
  const suya = estado.recursos.explotacion!;
  if (quien === 'estado') {
    if (paga) {
      (suya.pagos ??= []).push({ que, coste: c.coste, meses: X.plazo, quedan: X.plazo });
    } else (suya.conflicto ??= {})[que] = sumarMeses(fecha, C.meses);
  } else {
    if (c.coste < 0) estado.tesoreria -= c.coste;
    if (suya.conflicto?.[que]) delete suya.conflicto[que];
  }
  if (estado.mercado && c.prima) estado.mercado.recargo += c.prima;
  enfadar(estado, c.enfado, C.meses, fecha);
  apuntar(estado, pais, partida);
  const tipo: TipoDecision =
    quien === 'estado' ? 'nacionaliza' : antes.quien === 'estado' ? 'privatiza' : 'explotacion';
  return anotarDecision(partida, pais, tipo, {
    fecha,
    popularidad: c.popularidad,
    ...(c.coste > 0 ? { coste: c.coste } : {}),
    recursos: {
      que,
      quien: [antes.quien, quien],
      ...(quien === 'estado' ? { paga } : {}),
      ...(c.coste < 0 ? { venta: -c.coste } : {}),
    },
  });
}

// ── La parte que cobra el Estado ──

export interface CondicionesCobro {
  /** Lo que ingresa de más al año (dólares de hoy) y lo que cambia al año lo que se saca. */
  alAnio: number;
  anima: number;
  popularidad: number;
}
export function condicionesDeCobro(
  estado: ConRecursos,
  pais: string,
  que: Explotable,
  parte: number,
  mundo: Mundo,
): CondicionesCobro {
  const hoy = explotaHoy(estado, pais, que);
  const nuevo: Explota = { ...hoy, cobra: parte };
  const valor = valorHoy(estado, que, mundo);
  return {
    alAnio: Math.round(
      (cobraDeMas(estado, pais, que, valor, nuevo) - cobraDeMas(estado, pais, que, valor, hoy)) *
        estado.economia.nivelPrecios,
    ),
    anima: animaDe(estado, pais, que, nuevo) - animaDe(estado, pais, que, hoy),
    popularidad: decimas(
      O.cobra * 10 * (parte - hoy.cobra) * Math.sqrt(pesaEnElPais(estado, valor)),
    ),
  };
}
function cambiarCobro(
  partida: Partida,
  pais: string,
  estado: EstadoX,
  { que, parte }: { que: Explotable; parte: number },
  fecha: string,
): Acontecimiento | null {
  if (!Number.isFinite(parte) || !explotablesDe(estado).includes(que)) return null;
  const ahora = redondo(entre(parte, 0, config.maximo));
  const hoy = explotaHoy(estado, pais, que);
  if (ahora === hoy.cobra) return null;
  const { popularidad } = condicionesDeCobro(estado, pais, que, ahora, partida);
  ponerExplota(estado, pais, que, { ...hoy, cobra: ahora });
  apuntar(estado, pais, partida);
  return anotarDecision(partida, pais, 'explotacion', {
    fecha,
    popularidad,
    intensidad: 1,
    recursos: { que, cobra: [hoy.cobra, ahora] },
  });
}

// ── No dejar vender fuera ──

export type ImpedimentoVeto = 'nadaQueVender' | 'pronto';
/** Lo que vende fuera un país de un mineral, y la parte de lo que se vende en el mundo. */
export function vendeFuera(
  partida: Pick<Partida, 'paises' | 'minerales'>,
  pais: string,
  que: Mineral,
): { cuanto: number; parte: number } {
  const { minerales: mundo, paises } = partida;
  const estado = paises[pais];
  if (!mundo || !conRecursos(estado)) return { cuanto: 0, parte: 0 };
  let total = 0;
  let suyo = 0;
  for (const [otro, e] of Object.entries(paises)) {
    if (!conRecursos(e)) continue;
    const gasta = loQueGasta(e, otro, que, mundo);
    const n = Math.max(0, (e.recursos.minas[que]?.saca ?? 0) - gasta);
    if (otro === pais) suyo = n;
    if (otro === pais || !vetado(e, que, gasta)) total += n;
  }
  return { cuanto: suyo, parte: total > 0 ? suyo / total : 0 };
}
export function impedimentoVeto(
  partida: Pick<Partida, 'paises' | 'minerales' | 'fecha'>,
  pais: string,
  que: Mineral,
): ImpedimentoVeto | null {
  const estado = partida.paises[pais];
  if (!conRecursos(estado)) return 'nadaQueVender';
  const desde = estado.recursos.veto?.[que];
  if (desde) return partida.fecha < sumarMeses(desde, V.espera) ? 'pronto' : null;
  return vendeFuera(partida, pais, que).cuanto > 0 ? null : 'nadaQueVender';
}
export interface CondicionesVeto {
  /** Lo que se deja de vender fuera al año (dólares de hoy) y la parte de lo que se vende en el mundo. */
  vende: number;
  parte: number;
  popularidad: number;
  prima: number;
  /** Los que más compran, que son los que se enfadan. */
  compran: string[];
}
export function condicionesDeVeto(partida: Partida, pais: string, que: Mineral): CondicionesVeto {
  const estado = partida.paises[pais] as EstadoX;
  const { cuanto, parte } = vendeFuera(partida, pais, que);
  const vale = valeEn2010(que, cuanto) * (partida.minerales?.precio[que] ?? 1);
  const pesa = Math.sqrt(pesaEnElPais(estado, vale));
  return {
    vende: Math.round(vale * estado.economia.nivelPrecios),
    parte,
    // (Gusta guardar lo del país; a quienes viven de venderlo, no.)
    popularidad: decimas(O.veto * (0.4 - 2.2 * pesa)),
    prima: decimas(V.prima * pesa),
    compran: quienVende(partida, que, 'compra', 3).map((x) => x.pais),
  };
}
function vetar(
  partida: Partida,
  pais: string,
  estado: EstadoX,
  { que, si }: { que: Mineral; si: boolean },
  fecha: string,
): Acontecimiento | null {
  const { recursos: r } = estado;
  if (!MINERALES.includes(que) || si === !!r.veto?.[que]) return null;
  if (impedimentoVeto(partida, pais, que)) return null;
  if (!si) {
    delete r.veto![que];
    if (Object.keys(r.veto!).length === 0) delete r.veto;
    apuntar(estado, pais, partida);
    return anotarDecision(partida, pais, 'finVeto', { fecha, popularidad: 0.2, recursos: { que } });
  }
  const c = condicionesDeVeto(partida, pais, que);
  (r.veto ??= {})[que] = fecha;
  if (estado.mercado && c.prima) estado.mercado.recargo += c.prima;
  enfadar(estado, Math.min(0.8, V.enfado * c.parte), V.meses, fecha);
  apuntar(estado, pais, partida);
  return anotarDecision(partida, pais, 'veto', {
    fecha,
    popularidad: c.popularidad,
    recursos: { que, parte: Math.round(1000 * c.parte) / 1000, paises: c.compran },
  });
}

// ── La reserva ──

export interface CondicionesReserva {
  /** Lo que hay que guardar, en su unidad, y lo que costaría comprar lo que falta al precio de hoy (dólares). */
  cuanto: number;
  coste: number;
  /** Lo que cuesta tenerla al año. */
  tener: number;
}
export function condicionesDeReserva(
  estado: ConRecursos,
  pais: string,
  que: Mineral,
  meses: number,
  mundo: MercadoDeMinerales,
): CondicionesReserva {
  const alMes = loQueGasta(estado, pais, que, mundo) / 12;
  const cuanto = meses * alMes;
  const hay = estado.recursos.explotacion?.guarda?.[que]?.hay ?? 0;
  const vale = (n: number): number =>
    Math.round(valeEn2010(que, n) * mundo.precio[que] * estado.economia.nivelPrecios);
  return { cuanto, coste: vale(cuanto - hay), tener: vale(G.tener * cuanto) };
}
function guardar(
  partida: Partida,
  pais: string,
  estado: EstadoX,
  { que, meses }: { que: Mineral; meses: number },
  fecha: string,
): Acontecimiento | null {
  const { minerales: mundo } = partida;
  if (!mundo || !MINERALES.includes(que) || !G.meses.includes(meses)) return null;
  if (!(loQueGasta(estado, pais, que, mundo) > 0)) return null;
  const suya = (estado.recursos.explotacion ??= {});
  const antes = suya.guarda?.[que];
  if ((antes?.meses ?? 0) === meses) return null;
  const { coste } = condicionesDeReserva(estado, pais, que, meses, mundo);
  (suya.guarda ??= {})[que] = { meses, hay: antes?.hay ?? 0 };
  return anotarDecision(partida, pais, 'reservaMineral', {
    fecha,
    popularidad: 0,
    coste,
    intensidad: 1,
    recursos: { que, guarda: [antes?.meses ?? 0, meses] },
  });
}

/** Decide sobre quién explota los recursos de un país; null si no cambia nada. */
export function decidirExplotacion(
  partida: Partida,
  pais: string,
  accion: AccionExplotacion,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conRecursos(estado)) return null;
  if ('empresa' in accion) return cambiarEmpresa(partida, pais, estado, accion.empresa, fecha);
  if ('cobra' in accion) return cambiarCobro(partida, pais, estado, accion.cobra, fecha);
  if ('veto' in accion) return vetar(partida, pais, estado, accion.veto, fecha);
  return guardar(partida, pais, estado, accion.guarda, fecha);
}

// ── Cada mes ──

/** Lo que se paga, lo que se guarda, lo que cobra el Estado y lo que se olvida. */
export function mesDeExplotacion(
  partida: Partida,
  pais: string,
  estado: EstadoX,
  fecha: string,
): void {
  const { minerales: mundo } = partida;
  const { recursos: r } = estado;
  moverFabricas(estado);
  const x = r.explotacion;
  if (!x || !mundo) return;
  if (x.guarda) {
    const gasta = Object.fromEntries(
      MINERALES.map((que) => [que, loQueGasta(estado, pais, que, mundo)]),
    ) as Record<Mineral, number>;
    moverReservas(estado, gasta, mundo);
  }
  if (x.pagos) {
    for (const p of x.pagos) p.quedan -= 1;
    x.pagos = x.pagos.filter((p) => p.quedan > 0);
    if (x.pagos.length === 0) delete x.pagos;
  }
  for (const [que, hasta] of Object.entries(x.conflicto ?? {})) {
    if (fecha >= hasta) delete x.conflicto![que as Explotable];
  }
  if (x.conflicto && Object.keys(x.conflicto).length === 0) delete x.conflicto;
  if (x.enfado && fecha >= x.enfado.hasta) delete x.enfado;
  apuntar(estado, pais, partida);
  if (Object.keys(x).length === 0) delete r.explotacion;
}

// ── Qué hacen los demás países ──

/** Cada enero, los países que viven de sus recursos: a veces aciertan y a veces no. */
export function explotacionDeLaIa(
  partida: Partida,
  pais: string,
  estado: EstadoX,
  fecha: string,
  azar: Azar,
): void {
  const { minerales: mundo, combustibles } = partida;
  if (!mundo) return;
  const { presupuesto, economia, mercado, recursos: r } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const apurado = saldo < -0.06 || !!mercado?.quiebra || tutelado(mercado);
  const pib = Math.max(1, economia.pib);
  const suyos = explotablesDe(estado)
    .map((que) => ({ que, vale: valorHoy(estado, que, partida) }))
    .filter(({ vale }) => vale / pib > I.pesa)
    .sort((a, b) => b.vale - a.vale);
  const principal = suyos[0]?.que;
  if (principal) {
    const hoy = explotaHoy(estado, pais, principal);
    const precio = esMineral(principal)
      ? mundo.lento[principal]
      : (combustibles?.lento[principal] ?? 1);
    const empresa = (quien: Quien, paga = false): void => {
      cambiarEmpresa(partida, pais, estado, { que: principal, quien, paga }, fecha);
    };
    const cobro = (mas: number): void => {
      const parte = hoy.cobra + mas * config.paso;
      cambiarCobro(partida, pais, estado, { que: principal, parte }, fecha);
    };
    if (hoy.quien === 'fuera' && precio > I.caro && azar.probabilidad(I.nacionaliza)) {
      empresa('estado', saldo > -0.03 && !azar.probabilidad(I.yerra));
    } else if (hoy.quien === 'estado' && apurado && azar.probabilidad(I.vende)) {
      empresa(azar.probabilidad(0.5) ? 'fuera' : 'pais');
    } else if (azar.probabilidad(I.cobra)) {
      const normal = config.normal[esMineral(principal) ? 'mineral' : 'combustible'][hoy.quien];
      if ((apurado || precio > I.caro) && hoy.cobra < normal + 0.2) cobro(1);
      else if (precio < I.barato && hoy.cobra > 0.05) cobro(-1);
      else if (azar.probabilidad(I.yerra) && hoy.cobra < normal + 0.2) cobro(2);
    }
  }
  for (const que of Object.keys(r.veto ?? {}) as Mineral[]) {
    // (Cuando hace falta el dinero o lo que se vendía ya lo venden otros, se deja.)
    if (azar.probabilidad(apurado || mundo.precio[que] < 1.2 ? 0.7 : I.acaba)) {
      vetar(partida, pais, estado, { que, si: false }, fecha);
    }
  }
  if (!apurado && !r.veto && azar.probabilidad(I.veto * 6)) {
    const que = azar.elegir(MINERALES);
    const { parte } = vendeFuera(partida, pais, que);
    if (parte > 0.12 && azar.probabilidad(mundo.precio[que] > 1.2 ? 1 : I.yerra)) {
      avisarDelVeto(partida, vetar(partida, pais, estado, { que, si: true }, fecha));
    }
  }
  if (!apurado && concienciaDe(estado) > 0.5 && azar.probabilidad(I.guarda)) {
    // (Lo que más gasta de lo que falta o está muy caro.)
    const que = MINERALES.filter(
      (m) =>
        config.falta.pesa[m] > 0.01 &&
        (faltaDe(mundo, m) > 0 || mundo.precio[m] > 2) &&
        loQueGasta(estado, pais, m, mundo) > 0.01 * mundoEn2010()[m].saca,
    )[0];
    if (que) guardar(partida, pais, estado, { que, meses: azar.elegir([3, 6, 12]) }, fecha);
  }
}
/** Si otro país deja de vender algo que compra el del jugador, se avisa. */
export function avisarDelVeto(partida: Partida, hecho: Acontecimiento | null): void {
  const { que, parte = 0 } = (hecho?.recursos ?? {}) as HechoRecursos;
  const suyo = partida.paises[partida.jugador.paisId];
  const { minerales: mundo } = partida;
  if (!hecho || !que || !esMineral(que) || !mundo || parte < 0.15 || !conRecursos(suyo)) return;
  const gasta = loQueGasta(suyo, partida.jugador.paisId, que, mundo);
  if (gasta > (suyo.recursos.minas[que]?.saca ?? 0) && config.falta.pesa[que] >= 0.01) {
    avisar(partida, hecho);
  }
}
/** En el país del jugador se avisa si algo que vende o compra cambia mucho de precio, o si falta. */
export function avisarDelMercado(partida: Partida, fecha: string): void {
  const { minerales: mundo, jugador } = partida;
  const pais = jugador.paisId;
  const estado = partida.paises[pais];
  const antes = mundo?.serie.at(-13);
  if (!mundo || !antes || !conRecursos(estado)) return;
  const pib = Math.max(1, estado.economia.pib);
  MINERALES.forEach((que, k) => {
    const visto = mundo.aviso?.[que];
    if (visto && fecha < sumarMeses(visto, A.cada)) return;
    const gasta = loQueGasta(estado, pais, que, mundo);
    const vende = (estado.recursos.minas[que]?.saca ?? 0) - gasta;
    const quita = loQueQuita(estado, que, gasta, mundo);
    const cambia = mundo.precio[que] / antes[k]!;
    const pesa = Math.abs(valeEn2010(que, vende) * (mundo.precio[que] - antes[k]!)) / pib;
    const falta = quita > A.quita;
    if (!falta && (pesa < A.pesa || (cambia < A.sube && cambia > 1 / A.sube))) return;
    (mundo.aviso ??= {})[que] = fecha;
    const hecho = anotarDecision(partida, pais, falta ? 'faltaMineral' : 'precioMineral', {
      fecha,
      popularidad: falta ? -decimas(Math.min(2, 0.3 + 60 * quita)) : 0,
      recursos: {
        que,
        precio: [antes[k]!, Math.round(1000 * mundo.precio[que]) / 1000],
        vende: vende > 0,
        ...(falta ? { quita: Math.round(1e4 * quita) / 1e4 } : {}),
      },
    });
    avisar(partida, hecho, falta);
  });
}
