/**
 * Lo que se decide sobre el petróleo y el gas (Fase 47): a quién se compra, cuánto se guarda para emergencias, cuánto
 * se saca y a quién se deja de vender. Con lo que hacen los demás países, los cortes y los paros. Las cuentas están
 * en src/sim/combustibles.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import {
  comprar,
  conCombustibles,
  contratosDe,
  diasGuardados,
  diasQueSeQuieren,
  enDolares,
  loQueCompra,
  loQuePagaria,
  loQuePueden,
  loQueVale,
  mesDeCombustibles,
  mesDelMundo,
  USOS_RESERVA,
  type Combustible,
  type Compras,
  type EstadoConCombustibles,
  type RitmoSacar,
  type UsoReserva,
} from './combustibles';
import { COMBUSTIBLES, esCombustible, type TipoCombustible } from './combustibles-2010';
import config from './config/combustibles.json';
import { anotarDecision } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { mirarEnergia } from './energia';
import { conInfraestructuras, zonasDe } from './infraestructuras';
import { grupoDe } from './ministros';
import { esDeCombustible, impedimentoGasoducto, sitiosDeGasoducto } from './obras-gas';
import { decidirObra, impedimentoNueva } from './obras-publicas';
import { pactoEntre } from './pactos-paises';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';

const K = config.contratos;
const X = config.corte;
const P = config.paron;
const V = config.aviso;
const I = config.ia;
const R = config.reserva;
const B = config.buscar;

export const PASO_CONTRATO = K.paso;
export const MAXIMO_CONTRATO = K.maximo;
export const MAXIMO_DIAS = R.maximo;

/** Lo que cambia de un combustible; lo que no se dice, sigue igual. */
export interface CambioCombustible {
  /** La parte de lo que se compra a un país (0 a 0,6); lo que quede sin contrato, en el mercado. */
  compra?: { a: string; parte: number };
  /** Los días de consumo que se quieren guardar, y para qué. */
  dias?: number;
  uso?: UsoReserva;
  ritmo?: RitmoSacar;
  /** Dejar de vender a un país, o volver a hacerlo. */
  corta?: { a: string; si: boolean };
  /** Buscar yacimientos nuevos. */
  busca?: true;
}
export interface AccionCombustible {
  combustible: TipoCombustible;
  cambio: CambioCombustible;
}

/** Lo que se cuenta de una decisión sobre un combustible, o de lo que pasa con él. */
export interface HechoCombustible {
  que: TipoCombustible;
  /** El otro país: el que vende, o al que se deja de vender. */
  otro?: string;
  compra?: [antes: number, ahora: number];
  dias?: [antes: number, ahora: number];
  uso?: UsoReserva;
  ritmo?: [antes: RitmoSacar, ahora: RitmoSacar];
  corta?: boolean;
  /** Se empieza a buscar; al acabar, lo que se ha encontrado (TWh; 0, nada). */
  busca?: true;
  encontrado?: number;
  /** Lo que se paga por un barril o por mil m³, antes y ahora (dólares). */
  precio?: [antes: number, ahora: number];
  /** La parte que falta o la que deja de llegar (tanto por uno). */
  falta?: number;
  meses?: number;
}

type EstadoC = EstadoPais & EstadoConCombustibles;
const completo = (estado: EstadoPais | undefined): estado is EstadoC => conCombustibles(estado);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
const centesimas = (n: number): number => Math.round(100 * n) / 100 || 0;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

// ── Decidir ──

/** Lo que de verdad cambia, o null si nada. */
export function cambioDeCombustible(
  { paises }: Pick<Partida, 'paises'>,
  pais: string,
  { combustible: que, cambio }: AccionCombustible,
): CambioCombustible | null {
  const estado = paises[pais];
  if (!completo(estado) || !esCombustible(que)) return null;
  const c = estado.energia.combustibles[que];
  const valido: CambioCombustible = {};
  if (cambio.compra) {
    const { a, parte } = cambio.compra;
    const hoy = contratosDe(c, pais, que);
    const otros = suma(Object.entries(hoy).map(([p, n]) => (p === a ? 0 : n)));
    const suya = centesimas(entre(parte, 0, Math.max(0, Math.min(K.maximo, 1 - otros))));
    const sube = suya > (hoy[a] ?? 0);
    if (
      Number.isFinite(parte) &&
      Math.abs(suya - (hoy[a] ?? 0)) >= 0.005 &&
      (!sube || !impedimentoContrato(paises, pais, que, a))
    ) {
      valido.compra = { a, parte: suya };
    }
  }
  if (cambio.dias !== undefined && Number.isFinite(cambio.dias)) {
    const dias = Math.round(entre(cambio.dias, 0, R.maximo));
    if (dias !== Math.round(diasQueSeQuieren(c, pais, que))) valido.dias = dias;
  }
  if (cambio.uso && USOS_RESERVA.includes(cambio.uso) && cambio.uso !== (c.uso ?? 'siFalta')) {
    valido.uso = cambio.uso;
  }
  if (
    cambio.ritmo !== undefined &&
    [-1, 0, 1].includes(cambio.ritmo) &&
    cambio.ritmo !== (c.ritmo ?? 0) &&
    c.saca > 0
  ) {
    valido.ritmo = cambio.ritmo;
  }
  if (cambio.corta) {
    const { a, si } = cambio.corta;
    const vendia = (clientesDe(paises, pais, que).find((x) => x.pais === a)?.twh ?? 0) > 0;
    if (si !== !!c.corta?.[a] && (vendia || !si)) valido.corta = { a, si };
  }
  if (cambio.busca && !c.busca) valido.busca = true;
  return Object.keys(valido).length > 0 ? valido : null;
}
/** Lo que cuesta buscar yacimientos (dólares). */
export const costeDeBuscar = (
  { economia }: Pick<EstadoPais, 'economia'>,
  c: Pick<Combustible, 'saca'>,
  que: TipoCombustible,
): number =>
  economia
    ? Math.round(
        (B.pib * economia.pib + B.saca * loQueVale(que, c.saca, 1)) * economia.nivelPrecios,
      )
    : 0;
/** La probabilidad de encontrar algo. */
export const suerteAlBuscar = ({
  reservas,
  gasta,
}: Pick<Combustible, 'reservas' | 'gasta'>): number => (reservas > 0.5 * gasta ? B.prob : B.sin);

export type ImpedimentoContrato = 'corta' | 'noTiene' | 'mismo';
/** Por qué un país no puede vender más; null si puede. */
export function impedimentoContrato(
  paises: Partida['paises'],
  pais: string,
  que: TipoCombustible,
  vendedor: string,
  puede = loQuePueden(paises, que),
): ImpedimentoContrato | null {
  if (vendedor === pais) return 'mismo';
  const c = paises[pais]?.energia?.combustibles?.[que];
  if (c?.cortan?.[vendedor]) return 'corta';
  const suyo = paises[vendedor]?.energia?.combustibles?.[que];
  if (!suyo || suyo.saca < 1.05 * suyo.gasta || (suyo.paro?.parte ?? 0) > 0.4) return 'noTiene';
  return puede(vendedor) < 0.9 ? 'noTiene' : null;
}

/** A quién vende un país con contrato, y cuánto (TWh al año). */
export function clientesDe(
  paises: Partida['paises'],
  vendedor: string,
  que: TipoCombustible,
): { pais: string; twh: number; parte: number; cortado: boolean }[] {
  const corta = paises[vendedor]?.energia?.combustibles?.[que].corta;
  return Object.entries(paises)
    .flatMap(([pais, estado]) => {
      if (!conCombustibles(estado) || pais === vendedor) return [];
      const c = estado.energia.combustibles[que];
      const parte = contratosDe(c, pais, que)[vendedor] ?? 0;
      const twh = parte * loQueCompra(c);
      return twh > 0.05 ? [{ pais, twh, parte, cortado: !!corta?.[pais] }] : [];
    })
    .sort((a, b) => b.twh - a.twh);
}

export interface CondicionesCombustible {
  /** Lo que se paga ahora (dólares): romper contratos. */
  coste: number;
  /** Lo que cuesta llenar la reserva o lo que da venderla, en total y al año en tenerla (dólares). */
  reserva: number;
  tener: number;
  /** Lo que se deja de vender al año (dólares). */
  pierde: number;
  popularidad: number;
}
/** Lo que cuesta y lo que gusta un cambio. */
export function condicionesDeCombustible(
  partida: Pick<Partida, 'paises' | 'combustibles'>,
  pais: string,
  accion: AccionCombustible,
): CondicionesCombustible | null {
  const cambio = cambioDeCombustible(partida, pais, accion);
  const estado = partida.paises[pais];
  if (!cambio || !completo(estado)) return null;
  const { combustible: que } = accion;
  const c = estado.energia.combustibles[que];
  const { nivelPrecios } = estado.economia;
  const mundo = partida.combustibles?.precio[que] ?? 1;
  const vale = (twh: number): number => loQueVale(que, twh, mundo) * nivelPrecios;
  let coste = 0;
  let popularidad = 0;
  let pierde = 0;
  if (cambio.compra) {
    const antes = contratosDe(c, pais, que)[cambio.compra.a] ?? 0;
    const cortado = !!c.cortan?.[cambio.compra.a];
    // (Si es el otro quien no cumple, romperlo no cuesta nada.)
    if (!cortado) {
      coste += K.romper * vale(Math.max(0, antes - cambio.compra.parte) * loQueCompra(c));
    }
  }
  let reserva = 0;
  let tener = 0;
  if (cambio.dias !== undefined) {
    const faltan = ((cambio.dias - diasGuardados(c)) * c.gasta) / 365;
    reserva = vale(faltan);
    tener = R.tener * vale(faltan);
  }
  if (cambio.uso === 'vender') reserva -= vale(c.guarda);
  if (cambio.busca) coste += costeDeBuscar(estado, c, que);
  if (cambio.corta?.si) {
    const suyo = clientesDe(partida.paises, pais, que).find((x) => x.pais === cambio.corta!.a);
    pierde = vale(suyo?.twh ?? 0);
    popularidad -= 0.3;
  }
  return {
    coste: Math.round(coste),
    reserva: Math.round(reserva),
    tener: Math.round(tener),
    pierde: Math.round(pierde),
    popularidad: decimas(popularidad),
  };
}

/** Lo que llega de cada país, hoy o con otros contratos, y lo que se pagará (frente a 2010). */
export function comprasDe(
  partida: Pick<Partida, 'paises' | 'combustibles' | 'fecha'>,
  pais: string,
  que: TipoCombustible,
  compra?: { a: string; parte: number },
): (Compras & { precio: number }) | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  const { combustibles } = estado.energia;
  const suyo = combustibles[que];
  const c = compra
    ? { ...suyo, compra: { ...contratosDe(suyo, pais, que), [compra.a]: compra.parte } }
    : suyo;
  const nuevo = {
    ...estado,
    energia: { ...estado.energia, combustibles: { ...combustibles, [que]: c } },
  };
  const paises = compra ? { ...partida.paises, [pais]: nuevo } : partida.paises;
  const compras = comprar(nuevo, pais, que, loQuePueden(paises, que), partida.fecha);
  const mundo = partida.combustibles?.precio[que] ?? 1;
  return { ...compras, precio: loQuePagaria(que, c, compras.mercado, compras.falta, mundo) };
}
/** Los que pueden vender más, de más a menos: los que tienen de sobra y no han cortado. */
export function quienPuedeVender(
  paises: Partida['paises'],
  pais: string,
  que: TipoCombustible,
): string[] {
  const puede = loQuePueden(paises, que);
  return Object.entries(paises)
    .filter(([id, e]) => {
      const c = e.energia?.combustibles?.[que];
      return id !== pais && !!c && c.saca - c.gasta > 5 && c.saca > 1.05 * c.gasta;
    })
    .filter(([id]) => !impedimentoContrato(paises, pais, que, id, puede))
    .sort(([, a], [, b]) => {
      const sobra = (e: EstadoPais): number =>
        e.energia!.combustibles![que].saca - e.energia!.combustibles![que].gasta;
      return sobra(b) - sobra(a);
    })
    .map(([id]) => id);
}

/** Para siempre, hasta que se diga otra cosa. */
export const SIN_FECHA = '9999-01-01';
/** Decide sobre el petróleo o el gas en un país; null si no cambia nada. */
export function decidirCombustible(
  partida: Partida,
  pais: string,
  accion: AccionCombustible,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  const cambio = cambioDeCombustible(partida, pais, accion);
  const condiciones = condicionesDeCombustible(partida, pais, accion);
  if (!cambio || !condiciones || !completo(estado)) return null;
  const { combustible: que } = accion;
  const c = estado.energia.combustibles[que];
  const hecho: HechoCombustible = { que };
  if (cambio.compra) {
    const { a, parte } = cambio.compra;
    const hoy = contratosDe(c, pais, que);
    hecho.otro = a;
    hecho.compra = [hoy[a] ?? 0, parte];
    c.compra = { ...hoy, [a]: parte };
    if (!(parte > 0)) delete c.compra[a];
  }
  if (cambio.dias !== undefined) {
    hecho.dias = [Math.round(diasQueSeQuieren(c, pais, que)), cambio.dias];
    c.dias = cambio.dias;
    if (c.uso === 'vender') delete c.uso;
  }
  if (cambio.uso) {
    hecho.uso = cambio.uso;
    if (cambio.uso === 'siFalta') delete c.uso;
    else c.uso = cambio.uso;
  }
  if (cambio.ritmo !== undefined) {
    hecho.ritmo = [c.ritmo ?? 0, cambio.ritmo];
    c.puede ??= c.saca;
    if (cambio.ritmo === 0) delete c.ritmo;
    else c.ritmo = cambio.ritmo;
  }
  if (cambio.corta) {
    const { a, si } = cambio.corta;
    hecho.otro = a;
    hecho.corta = si;
    cortarCombustible(partida.paises, pais, a, que, si ? SIN_FECHA : null, fecha);
  }
  if (cambio.busca) {
    hecho.busca = true;
    c.busca = sumarMeses(fecha, B.meses);
  }
  estado.tesoreria -= condiciones.coste;
  mirarEnergia(estado);
  return anotarDecision(partida, pais, 'combustible', {
    fecha,
    ...(condiciones.coste ? { coste: condiciones.coste } : {}),
    popularidad: condiciones.popularidad,
    energia: { combustible: hecho },
  });
}
/** Un país deja de vender a otro hasta una fecha, o vuelve a hacerlo (null). */
export function cortarCombustible(
  paises: Partida['paises'],
  vendedor: string,
  comprador: string,
  que: TipoCombustible,
  hasta: string | null,
  fecha: string,
): void {
  const suyo = paises[vendedor]?.energia?.combustibles?.[que];
  const otro = paises[comprador]?.energia?.combustibles?.[que];
  if (!suyo || !otro) return;
  if (hasta) {
    (suyo.corta ??= {})[comprador] = fecha;
    (otro.cortan ??= {})[vendedor] = hasta;
    return;
  }
  for (const [de, quien] of [
    [suyo.corta, comprador],
    [otro.cortan, vendedor],
  ] as const) {
    if (de) delete de[quien];
  }
  if (suyo.corta && Object.keys(suyo.corta).length === 0) delete suyo.corta;
  if (otro.cortan && Object.keys(otro.cortan).length === 0) delete otro.cortan;
}

// ── Cada mes ──

/** Cada mes, antes que los países: el mercado, los cortes y los paros. */
export function combustiblesDelMundo(partida: Partida, fecha: string, azar: Azar): void {
  if (!partida.combustibles) return;
  acabarCortes(partida, fecha);
  acabarBusquedas(partida, fecha, azar);
  puedeCortar(partida, fecha, azar);
  puedeParar(partida, fecha, azar);
  mesDelMundo(partida, fecha, azar);
  if (fecha.slice(5, 7) === '01') cadaEnero(partida, fecha, azar);
}

function acabarCortes(partida: Partida, fecha: string): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!completo(estado)) continue;
    for (const que of COMBUSTIBLES) {
      for (const [vendedor, hasta] of Object.entries(
        estado.energia.combustibles[que].cortan ?? {},
      )) {
        if (hasta > fecha) continue;
        cortarCombustible(partida.paises, vendedor, pais, que, null, fecha);
        if (pais !== partida.jugador.paisId) continue;
        const hecho = anotarDecision(partida, vendedor, 'vuelveCombustible', {
          fecha,
          energia: { combustible: { que, otro: pais } },
        });
        avisar(partida, hecho, false);
      }
    }
  }
}

/** Lo que se encuentra al buscar yacimientos: a veces, nada. */
function acabarBusquedas(partida: Partida, fecha: string, azar: Azar): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!completo(estado)) continue;
    for (const que of COMBUSTIBLES) {
      const c = estado.energia.combustibles[que];
      if (!c.busca || c.busca > fecha) continue;
      delete c.busca;
      const hay = c.reservas > 0.5 * c.gasta;
      let encontrado = 0;
      if (azar.probabilidad(suerteAlBuscar(c))) {
        const [min, max] = (hay ? B.encuentra : B.anios) as [number, number];
        const cuanto = min + azar.siguiente() * (max - min);
        encontrado = Math.round(cuanto * (hay ? c.reservas : c.gasta));
        // (Se puede sacar más, poco a poco.)
        c.puede = (c.puede ?? c.saca) + (hay ? B.sube * cuanto * c.saca : encontrado / B.dura);
        c.reservas += encontrado;
      }
      const hecho = anotarDecision(partida, pais, 'busquedaAcaba', {
        fecha,
        popularidad: encontrado > 0 ? 1 : -0.5,
        energia: { combustible: { que, encontrado } },
      });
      if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
    }
  }
}

/** Un país que vende mucho deja de vender a uno que depende de él. */
function puedeCortar(partida: Partida, fecha: string, azar: Azar): void {
  const { paises, jugador } = partida;
  for (const [vendedor, estado] of Object.entries(paises)) {
    if (!completo(estado) || vendedor === jugador.paisId) continue;
    for (const que of COMBUSTIBLES) {
      const c = estado.energia.combustibles[que];
      if (c.vende < X.vende || c.corta) continue;
      const cerrado = estado.gabinete && grupoDe(estado.gabinete) ? X.cerrado : 1;
      if (!azar.probabilidad(X.alMes * cerrado)) continue;
      // (Con un pacto de energía no se corta.)
      const dependen = clientesDe(paises, vendedor, que).filter(
        (x) => x.parte >= X.desde && !pactoEntre(partida, vendedor, x.pais, 'energia'),
      );
      if (dependen.length === 0) continue;
      const a = dependen[Math.floor(azar.siguiente() * dependen.length)]!;
      const [min, max] = X.meses as [number, number];
      const meses = min + Math.floor(azar.siguiente() * (max - min + 1));
      cortarCombustible(paises, vendedor, a.pais, que, sumarMeses(fecha, meses), fecha);
      const suyo = paises[a.pais]!.energia!.combustibles![que];
      const hecho = anotarDecision(partida, vendedor, 'cortaCombustible', {
        fecha,
        intensidad: a.pais === jugador.paisId ? 3 : 2,
        energia: {
          combustible: {
            que,
            otro: a.pais,
            falta: centesimas((a.parte * loQueCompra(suyo)) / Math.max(1e-6, suyo.gasta)),
          },
        },
      });
      if (a.pais === jugador.paisId) {
        const otro = paises[a.pais]!;
        otro.popularidad = Math.max(1, otro.popularidad + X.popularidad);
        avisar(partida, hecho);
      }
    }
  }
}

/** Una huelga o un sabotaje en los pozos de un país que vende. */
function puedeParar(partida: Partida, fecha: string, azar: Azar): void {
  if (!azar.probabilidad(P.alMes)) return;
  const { paises, jugador } = partida;
  const venden = Object.entries(paises).flatMap(([pais, estado]) =>
    completo(estado)
      ? COMBUSTIBLES.flatMap((que) => {
          const c = estado.energia.combustibles[que];
          if (c.vende < P.vende || c.paro) return [];
          // (Más, donde al Gobierno lo quieren menos.)
          return [{ pais, que, c, peso: 1 + Math.max(0, 50 - estado.popularidad) / 15 }];
        })
      : [],
  );
  const total = suma(venden.map((v) => v.peso));
  let va = azar.siguiente() * total;
  const toca = venden.find((v) => (va -= v.peso) <= 0);
  if (!toca) return;
  const { pais, que, c } = toca;
  const [poca, mucha] = P.parte as [number, number];
  const [min, max] = P.meses as [number, number];
  const parte = centesimas(poca + azar.siguiente() * (mucha - poca));
  const meses = min + Math.floor(azar.siguiente() * (max - min + 1));
  c.puede ??= c.saca;
  c.paro = { parte, hasta: sumarMeses(fecha, meses) };
  const hecho = anotarDecision(partida, pais, 'paroPozos', {
    fecha,
    popularidad: -1,
    intensidad: parte > 0.45 ? 3 : 2,
    energia: { combustible: { que, falta: parte, meses } },
  });
  if (pais === jugador.paisId) avisar(partida, hecho);
}

/** Pasa un mes en un país, después del mercado del mundo; y cuenta si se encarece o si falta. */
export function mesDeCombustiblesDe(partida: Partida, pais: string, fecha: string): void {
  const estado = partida.paises[pais];
  const { combustibles: mundo } = partida;
  if (!mundo || !completo(estado)) return;
  const gasto = mesDeCombustibles(estado, pais, mundo);
  if (gasto) estado.energia.gastoCombustibles = gasto;
  else delete estado.energia.gastoCombustibles;
  for (const que of COMBUSTIBLES) {
    const c = estado.energia.combustibles[que];
    if (pais === partida.jugador.paisId) contarElPrecio(partida, pais, que, c, fecha);
    contarLaFalta(partida, pais, que, c, fecha);
  }
}
function contarElPrecio(
  partida: Partida,
  pais: string,
  que: TipoCombustible,
  c: Combustible,
  fecha: string,
): void {
  if (c.aviso && fecha < sumarMeses(c.aviso, V.meses)) return;
  const visto = c.visto ?? 1;
  const veces = c.precio / visto;
  if (veces < 1 + V.sube && veces > 1 - V.baja) return;
  c.visto = c.precio;
  c.aviso = fecha;
  const [min, max] = V.limites as [number, number];
  const hecho = anotarDecision(partida, pais, veces > 1 ? 'subeCombustible' : 'bajaCombustible', {
    fecha,
    popularidad: decimas(
      entre(-V.popularidad * Math.log(veces) * (veces > 1 ? 1.4 : 0.7), min, max),
    ),
    energia: {
      combustible: { que, precio: [enDolares(que, visto), enDolares(que, c.precio)] },
    },
  });
  avisar(partida, hecho, false);
}
function contarLaFalta(
  partida: Partida,
  pais: string,
  que: TipoCombustible,
  c: Combustible,
  fecha: string,
): void {
  // (Donde casi no se usa, no se nota.)
  const pesa = loQueVale(que, c.gasta, 1) / c.base.pib / V.pesa;
  const falta = (c.falta / Math.max(1e-6, c.gasta)) * Math.min(1, pesa);
  if (falta < V.falta || (c.avisoFalta && fecha < sumarMeses(c.avisoFalta, V.cada))) return;
  c.avisoFalta = fecha;
  const hecho = anotarDecision(partida, pais, 'faltaCombustible', {
    fecha,
    popularidad: -decimas(Math.min(V.maximo, 0.5 + V.disgusta * falta)),
    intensidad: falta > 0.1 ? 3 : 2,
    energia: { combustible: { que, falta: Math.round(1000 * falta) / 1000 } },
  });
  if (pais === partida.jugador.paisId) avisar(partida, hecho);
}

// ── Qué hacen los demás países ──

function cadaEnero(partida: Partida, fecha: string, azar: Azar): void {
  const { paises, combustibles: mundo, jugador } = partida;
  for (const que of COMBUSTIBLES) {
    const total = suma(Object.values(paises).map((e) => e.energia?.combustibles?.[que].vende ?? 0));
    const precio = mundo!.precio[que];
    const puede = loQuePueden(paises, que);
    const venden = Object.entries(paises)
      .filter(([, e]) => {
        const c = e.energia?.combustibles?.[que];
        return !!c && c.saca > 1.2 * c.gasta && !c.paro;
      })
      .map(([id]) => id)
      .filter((id) => puede(id) > 0.97);
    for (const [pais, estado] of Object.entries(paises)) {
      if (!completo(estado) || pais === jugador.paisId) continue;
      const c = estado.energia.combustibles[que];
      // Los que más venden sacan menos si está barato, y más si está caro.
      if (c.vende > I.grande * total) {
        const quiere: RitmoSacar = precio < I.menos ? -1 : precio > I.mas ? 1 : 0;
        if (quiere !== (c.ritmo ?? 0) && azar.probabilidad(I.probabilidad)) {
          decidirCombustible(partida, pais, { combustible: que, cambio: { ritmo: quiere } }, fecha);
        }
      }
      // Al que se le agotan, busca más.
      if (c.saca > 5 && c.reservas < 15 * c.saca && !c.busca && azar.probabilidad(B.ia)) {
        decidirCombustible(partida, pais, { combustible: que, cambio: { busca: true } }, fecha);
      }
      buscarOtros(paises, pais, que, c, venden, puede, azar);
      if (que === 'gas' && c.falta > I.obras * c.gasta) traerMasGas(partida, pais, estado, fecha);
    }
  }
}
/** Falta gas porque no cabe: un gasoducto con quien tenga de sobra, o una planta en la costa. */
function traerMasGas(partida: Partida, pais: string, estado: EstadoC, fecha: string): void {
  const { presupuesto, economia, mercado } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  if (mercado?.quiebra || saldo < I.saldo || !conInfraestructuras<EstadoC>(estado)) return;
  if (estado.infraestructuras.obras.some((o) => esDeCombustible(o.tipo))) return;
  const comun = { tipo: 'construir', edificios: 1, ritmo: 'normal' } as const;
  const costa = zonasDe(estado).find((r) => !impedimentoNueva(estado, 'regasificadoras', r));
  const sitio = sitiosDeGasoducto(estado).find(
    ({ otro, km }) =>
      (km < 1200 || !costa) &&
      !impedimentoGasoducto(estado, otro, partida.paises[otro]) &&
      loQuePueden(partida.paises, 'gas')(otro) > 0.97,
  );
  if (sitio) {
    const { region, otro: hasta } = sitio;
    decidirObra(partida, pais, { ...comun, que: 'gasoductos', region, hasta }, fecha);
    return;
  }
  if (costa) {
    decidirObra(partida, pais, { ...comun, que: 'regasificadoras', region: costa }, fecha);
  }
}
/** Un país que compra: menos a quien le falla, y a otro lo que tenía que buscar en el mercado. */
function buscarOtros(
  paises: Partida['paises'],
  pais: string,
  que: TipoCombustible,
  c: Combustible,
  venden: readonly string[],
  puede: (vendedor: string) => number,
  azar: Azar,
): void {
  const compra = loQueCompra(c);
  if (compra < 1) return;
  const hoy = { ...contratosDe(c, pais, que) };
  let cambia = false;
  for (const [vendedor, parte] of Object.entries(hoy)) {
    const da = c.cortan?.[vendedor] ? I.deja : Math.max(I.deja, puede(vendedor));
    if (da > 0.97) continue;
    hoy[vendedor] = centesimas(parte * da);
    cambia = true;
  }
  const libre = 1 - suma(Object.values(hoy));
  if (libre > 0.15 && venden.length > 0) {
    // (Sobre todo, a los que ya se conocen.)
    const conocidos = venden.filter((v) => hoy[v]);
    const l = conocidos.length > 0 && azar.probabilidad(0.6) ? conocidos : venden;
    const a = l[Math.floor(azar.siguiente() * l.length)]!;
    if (!impedimentoContrato(paises, pais, que, a)) {
      hoy[a] = centesimas(Math.min(K.maximo, (hoy[a] ?? 0) + Math.min(0.15, 0.6 * libre)));
      cambia = true;
    }
  }
  if (cambia) c.compra = Object.fromEntries(Object.entries(hoy).filter(([, n]) => n >= 0.01));
}
