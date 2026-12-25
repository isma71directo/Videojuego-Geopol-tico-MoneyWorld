/**
 * Lo que decide el Gobierno sobre el precio de la electricidad (Fase 46): si lo fija el mercado, una tarifa o un
 * precio máximo, y a quién se corta antes si falta. Con lo que cuesta, lo que gusta, lo que hacen los demás países y
 * las noticias cuando sube o baja. Las cuentas, en src/sim/precio-luz.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/precio-luz.json';
import { anotarDecision } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { mirarEnergia, type Energia, type EstadoConEnergia } from './energia';
import { grupoDe } from './ministros';
import type { EstadoPais, Partida } from './partida';
import {
  conPrecio,
  CORTES,
  corteDe,
  loQueCuestaDarla,
  mirarPrecio,
  pagaDeMas,
  REGIMENES,
  type CorteLuz,
  type PrecioLuz,
  type RegimenLuz,
} from './precio-luz';
import { totalGastos, totalIngresos } from './presupuesto';

const O = config.opinion;
const V = config.aviso;
const I = config.ia;

/** Lo que cambia; lo que no se dice, sigue igual. */
export interface CambioPrecio {
  regimen?: RegimenLuz;
  /** Lo que se cobra a los hogares y a las empresas, frente a lo que cuesta (1, lo mismo). */
  tarifas?: [hogares: number, industria: number];
  /** El precio máximo, frente al de mercado (1, el mismo). */
  tope?: number;
  cortes?: CorteLuz;
}
/** Lo que se cuenta de lo que se decide o de lo que pasa con el precio. */
export interface HechoPrecio {
  regimen?: RegimenLuz;
  cortes?: CorteLuz;
  /** Lo que pagan los hogares y las empresas ($ de 2010 por MWh): antes y ahora. */
  hogares?: [antes: number, ahora: number];
  industria?: [antes: number, ahora: number];
  /** Lo que paga de más el Estado al año (dólares). */
  estado?: number;
}

type EstadoE = EstadoPais & EstadoConEnergia;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
const centimos = (n: number): number => Math.round(100 * n) / 100 || 0;
const valido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Los precios con un cambio puesto, o null si no cambia nada. */
export function precioTras(energia: Energia, cambio: CambioPrecio): PrecioLuz | null {
  if (!conPrecio(energia)) return null;
  const { precio } = energia;
  const nuevo: PrecioLuz = { ...precio };
  const regimen = cambio.regimen ?? precio.regimen;
  if (!REGIMENES.includes(regimen)) return null;
  nuevo.regimen = regimen;
  const copia = { ...energia, precio: nuevo };
  if (regimen === 'regulada') {
    delete nuevo.tope;
    const cuesta = loQueCuestaDarla(copia);
    const [min, max] = config.tarifa.limites as [number, number];
    const pide = cambio.tarifas;
    if (pide && valido(pide[0]) && valido(pide[1])) {
      nuevo.tarifas = pide.map((n, k) => centimos(entre(n, min, max) * cuesta[k]!)) as [
        number,
        number,
      ];
    } else nuevo.tarifas ??= [precio.hogares, precio.industria];
  } else delete nuevo.tarifas;
  if (regimen === 'maximo') {
    const [min, max] = config.maximo.limites as [number, number];
    if (valido(cambio.tope)) nuevo.tope = centimos(entre(cambio.tope, min, max) * precio.mayor);
    else nuevo.tope ??= precio.mayor;
  } else delete nuevo.tope;
  if (cambio.cortes && CORTES.includes(cambio.cortes)) {
    if (cambio.cortes === 'turnos') delete nuevo.cortes;
    else nuevo.cortes = cambio.cortes;
  }
  const igual =
    nuevo.regimen === precio.regimen &&
    nuevo.cortes === precio.cortes &&
    Math.abs((nuevo.tope ?? 0) - (precio.tope ?? 0)) < 0.5 &&
    [0, 1].every((k) => Math.abs((nuevo.tarifas?.[k] ?? 0) - (precio.tarifas?.[k] ?? 0)) < 0.5);
  if (igual) return null;
  mirarPrecio(copia);
  return nuevo;
}

export interface CondicionesPrecio {
  hogares: [antes: number, ahora: number];
  industria: [antes: number, ahora: number];
  /** Lo que paga (o gana) el Estado al año de más que hoy, en dólares de hoy. */
  estado: number;
  popularidad: number;
  confianza: number;
  /** Lo que subirán los precios del país (tanto por uno). */
  precios: number;
}
/** Lo que sube la inflación si cambia lo que pagan. */
const enLosPrecios = (hogares: number, industria: number): number =>
  config.efectos.precios[0]! * Math.log(hogares) + config.efectos.precios[1]! * Math.log(industria);

export function condicionesDePrecio(
  { energia, economia }: Pick<EstadoConEnergia, 'energia' | 'economia'>,
  cambio: CambioPrecio,
): CondicionesPrecio | null {
  const nuevo = precioTras(energia, cambio);
  if (!nuevo || !conPrecio(energia)) return null;
  const { precio } = energia;
  const [h, i] = [nuevo.hogares / precio.hogares, nuevo.industria / precio.industria];
  const [min, max] = O.limites as [number, number];
  const [menos, mas] = O.limitesEmpresas as [number, number];
  const otro = nuevo.regimen !== precio.regimen;
  // (Un precio máximo que no cubre el de mercado espanta a quien iba a construir.)
  const tapa = (p: PrecioLuz): number => (p.tope ? Math.max(0, 1 - p.tope / p.mayor) : 0);
  const confianza =
    entre(-O.empresas * Math.log(i), menos, mas) +
    (otro ? O.cambio[nuevo.regimen] : 0) -
    O.porMaximo * (tapa(nuevo) - tapa(precio));
  return {
    hogares: [precio.hogares, nuevo.hogares],
    industria: [precio.industria, nuevo.industria],
    estado: Math.round((nuevo.estado - precio.estado) * economia.nivelPrecios),
    popularidad: decimas(entre(-(h > 1 ? O.subir : O.bajar) * Math.log(h), min, max)),
    confianza: decimas(confianza),
    precios: enLosPrecios(h, i),
  };
}

/** Lo decide el Gobierno; null si no cambia nada. */
export function decidirPrecio(
  partida: Partida,
  pais: string,
  cambio: CambioPrecio,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais] as EstadoE | undefined;
  if (!estado?.energia) return null;
  const { energia, economia } = estado;
  const c = condicionesDePrecio(estado, cambio);
  const nuevo = precioTras(energia, cambio);
  if (!c || !nuevo) return null;
  const antes = energia.precio!;
  energia.precio = { ...nuevo, visto: nuevo.hogares };
  economia.preciosPendientes = (economia.preciosPendientes ?? 0) + c.precios;
  economia.confianzaEmpresas = entre(economia.confianzaEmpresas + c.confianza, 10, 95);
  mirarEnergia(estado);
  return anotarDecision(partida, pais, 'precioLuz', {
    fecha,
    popularidad: c.popularidad,
    energia: {
      precio: {
        ...(nuevo.regimen !== antes.regimen ? { regimen: nuevo.regimen } : {}),
        ...(nuevo.cortes !== antes.cortes ? { cortes: nuevo.cortes ?? 'turnos' } : {}),
        ...(Math.abs(c.hogares[1] - c.hogares[0]) > 0.5 ? { hogares: c.hogares } : {}),
        ...(Math.abs(c.industria[1] - c.industria[0]) > 0.5 ? { industria: c.industria } : {}),
        ...(Math.abs(c.estado) > 1e5 ? { estado: c.estado } : {}),
      },
    },
  });
}

// ── Cada mes ──

/** Lo que se nota de que hayan cambiado los precios este mes. */
export function notarElPrecio(
  partida: Partida,
  pais: string,
  estado: EstadoE,
  antes: Pick<PrecioLuz, 'hogares' | 'industria'>,
  fecha: string,
): void {
  const { energia, economia } = estado;
  const { precio } = energia;
  if (!precio) return;
  const empuje = enLosPrecios(precio.hogares / antes.hogares, precio.industria / antes.industria);
  if (Math.abs(empuje) > 1e-6) {
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) + empuje;
  }
  // (La gente se acostumbra poco a poco.)
  precio.visto = centimos(precio.visto + (precio.hogares - precio.visto) / V.olvido);
  if (precio.aviso && fecha < sumarMeses(precio.aviso, V.meses)) return;
  const esDelJugador = pais === partida.jugador.paisId;
  const veces = precio.hogares / Math.max(1e-6, precio.visto);
  const mucho = esDelJugador ? 1 : 2;
  const sube = veces > 1 + mucho * V.sube;
  if (!sube && veces > 1 - mucho * V.baja) return;
  const era = precio.visto;
  precio.visto = precio.hogares;
  precio.aviso = fecha;
  const [min, max] = O.limites as [number, number];
  const hecho = anotarDecision(partida, pais, sube ? 'subeLuz' : 'bajaLuz', {
    fecha,
    popularidad: decimas(entre(-(sube ? O.subir : O.bajar) * Math.log(veces), min, max)),
    energia: { precio: { hogares: [era, precio.hogares] } },
  });
  if (esDelJugador) avisar(partida, hecho, false);
}
/** Al faltar electricidad, las empresas a las que se corta la luz pierden confianza. */
export function notarElCorte({ energia, economia }: EstadoE): void {
  const { confianza } = corteDe(energia);
  if (confianza) {
    economia.confianzaEmpresas = Math.max(10, economia.confianzaEmpresas + confianza);
  }
}

/** Los demás países, cada enero. */
export function precioDeLaIa(
  partida: Partida,
  pais: string,
  estado: EstadoE,
  fecha: string,
  azar: Azar,
): void {
  const { energia, economia, presupuesto, popularidad } = estado;
  const { precio } = energia;
  if (!precio) return;
  const pib = Math.max(1, pibNominal(economia));
  const paga = (pagaDeMas(energia) * economia.nivelPrecios) / pib;
  const saldo = (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pib;
  if (precio.tarifas) {
    const cuesta = loQueCuestaDarla(energia as Parameters<typeof loQueCuestaDarla>[0]);
    const hoy = precio.tarifas.map((n, k) => n / cuesta[k]!) as [number, number];
    // Sale caro mantenerla: se sube, o se deja al mercado.
    if ((paga > I.caro || (saldo < I.saldo && precio.estado > 0)) && azar.probabilidad(I.alAnio)) {
      if (azar.probabilidad(I.mercado)) decidirPrecio(partida, pais, { regimen: 'mercado' }, fecha);
      else {
        const tarifas = hoy.map((n) => Math.min(Math.max(1, n), n * (1 + I.paso)));
        decidirPrecio(partida, pais, { tarifas: tarifas as [number, number] }, fecha);
      }
      return;
    }
    // Cuesta menos de lo que se cobra: se baja.
    if (hoy[0] > 1.1 && saldo > I.saldo && azar.probabilidad(I.alAnio)) {
      const tarifas = hoy.map((n) => Math.max(1, n * (1 - I.paso))) as [number, number];
      decidirPrecio(partida, pais, { tarifas }, fecha);
      return;
    }
  } else if (
    precio.regimen === 'mercado' &&
    precio.hogares > I.sube * precio.base.hogares &&
    popularidad < I.popularidad &&
    azar.probabilidad(I.maximo)
  ) {
    decidirPrecio(partida, pais, { regimen: 'maximo', tope: 0.8 }, fecha);
    return;
  } else if (precio.tope && precio.mayor <= precio.tope && azar.probabilidad(I.alAnio)) {
    // (Ya no hace falta.)
    decidirPrecio(partida, pais, { regimen: 'mercado' }, fecha);
    return;
  }
  // Falta de verdad: se decide a quién se corta.
  if (energia.falta > 0.03 * energia.demanda && !precio.cortes && azar.probabilidad(I.cortes)) {
    const cortes = estado.gabinete && grupoDe(estado.gabinete) ? 'hogares' : 'industria';
    decidirPrecio(partida, pais, { cortes }, fecha);
  }
}
