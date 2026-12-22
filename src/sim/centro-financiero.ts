/**
 * El centro financiero (ajuste f28-a3; decisión del jugador, 22/12/2026, GDD 6.1): ofrecer condiciones
 * ventajosas a los bancos de otros países para que se instalen. Traen empleo y recaudación, pero se les
 * perdonan impuestos (y a los del país también), sube la vivienda y los bancos tienen más dinero fuera.
 * Tardan años en llegar y se van en meses si se pierde la confianza. Los países compiten entre sí.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/centro-financiero.json.
 */
import { conDatos, servicioDe, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import { estadoDe, prestadoEnCasa, sumar, type Banca } from './banca';
import config from './config/centro-financiero.json';
import { anotarDecision } from './decisiones-ia';
import { instalarEnSector, pibNominal, type EconomiaPais } from './economia';
import { sumarMeses } from './efectos';
import type { Partida } from './partida';
import { saldo, type PresupuestoPais } from './presupuesto';

export interface CentroFinanciero {
  /** Lo que se ofrece a los bancos de fuera: 0 (nada), 1 (ventajas) o 2 (muchas ventajas). */
  nivel: number;
  /** Lo que ocupa en la economía (tanto por uno), y lo más que ha ocupado hasta ahora. */
  tamano: number;
  maximo: number;
  /** Lo que ya ocupaba al empezar, y lo atractivo que era entonces (0 a 100). */
  raiz: number;
  normal: number;
  /** Los puntos que no dependen de los bancos ni de la prima (se ponen al día cada mes). */
  fijo: number;
  /** Los empleos que ha traído y lo que ha costado al Estado (dólares de 2010). */
  empleos: number;
  coste: number;
  /** Desde cuándo se puede volver a cambiar lo que se ofrece. */
  desde?: string;
}

/** De qué dependen los puntos, por orden de importancia. */
export const COMPONENTES = [
  'bancos',
  'confianza',
  'estabilidad',
  'impuestos',
  'condiciones',
  'rivales',
] as const;
export type Atractivo = Record<(typeof COMPONENTES)[number], number>;

export const NIVELES = config.condiciones.map((_, nivel) => nivel);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const puntos = (parte: number, clave: keyof typeof config.puntos): number =>
  config.puntos[clave] * entre(parte, 0, 1);
const condiciones = (nivel: number) => config.condiciones[nivel] ?? config.condiciones[0]!;

const deLosBancos = (banca: Banca): number => {
  const total = sumar(banca.bancos, prestadoEnCasa);
  const solidos = sumar(
    banca.bancos,
    (b) => prestadoEnCasa(b) * (b.crisis ? 0 : config.solidez[estadoDe(b, banca)]),
  );
  return total > 0 ? puntos(solidos / total, 'bancos') : 0;
};
/** (Con una prima muy alta resta: nadie deja su dinero en un país que puede no pagar.) */
const deLaConfianza = (economia: Pick<EconomiaPais, 'primaRiesgo'>): number =>
  config.puntos.confianza * entre(1 - economia.primaRiesgo / config.primaMala, -1, 1);

/** Lo que pesan los demás países que ofrecen condiciones ventajosas (puntos que restan). */
export function rivalesDe(partida: Partida, pais: string): number {
  let suman = 0;
  for (const [id, { banca }] of Object.entries(partida.paises)) {
    const centro = banca?.centro;
    if (id === pais || !centro) continue;
    // (Solo compite el que ya atrae a alguien.)
    suman += centro.nivel * entre(centro.tamano / config.rivalSerio, 0, 1);
  }
  return -Math.min(config.rivales, config.porRival * suman) || 0;
}
const deLaPolitica = (
  estabilidad: number,
  impuestos: PresupuestoPais['impuestos'] | undefined,
): Pick<Atractivo, 'estabilidad' | 'impuestos'> => {
  const [mala, buena] = config.estabilidad as [number, number];
  const tipo = impuestos?.activos.sociedades === false ? 0 : (impuestos?.sociedades.general ?? 25);
  return {
    estabilidad: puntos((estabilidad - mala) / (buena - mala), 'estabilidad'),
    impuestos: puntos(1 - tipo / config.tipoAlto, 'impuestos'),
  };
};

/** Lo atractivo que es un país para los bancos de fuera, y de qué depende (suma de 0 a 100). */
export function atractivoDe(
  partida: Partida,
  pais: string,
  nivel?: number,
): Atractivo & { total: number } {
  const { banca, economia, mercado, presupuesto } = partida.paises[pais] as PaisConDatos & {
    banca: Banca;
  };
  const partes: Atractivo = {
    bancos: deLosBancos(banca),
    confianza: deLaConfianza(economia),
    ...deLaPolitica(mercado?.estabilidad ?? 0, presupuesto.impuestos),
    condiciones: condiciones(nivel ?? banca.centro?.nivel ?? 0).puntos,
    rivales: rivalesDe(partida, pais),
  };
  return {
    ...partes,
    total: entre(
      COMPONENTES.reduce((t, c) => t + partes[c], 0),
      0,
      100,
    ),
  };
}
const puntosFijos = ({ estabilidad, impuestos, rivales }: Atractivo): number =>
  estabilidad + impuestos + rivales;

/** Lo más que puede ocupar en la economía de un país: cuanto más pequeño, más. */
export function maximoDelCentro(economia: Pick<EconomiaPais, 'pib'>): number {
  const [base, porTamano] = config.grande as [number, number];
  const [minimo, maximo] = config.limites as [number, number];
  return entre(base - porTamano * Math.log10(Math.max(1, economia.pib / 1e9)), minimo, maximo);
}

/** Lo que acabaría ocupando si todo siguiera como ahora (tanto por uno). */
export function metaDelCentro(
  centro: CentroFinanciero,
  banca: Banca,
  economia: EconomiaPais,
): number {
  const total = entre(
    centro.fijo + condiciones(centro.nivel).puntos + deLosBancos(banca) + deLaConfianza(economia),
    0,
    100,
  );
  // (Lo que ya había en 2010 se queda mientras el país siga siendo igual de atractivo.)
  const suyo = centro.raiz * Math.pow(entre(total / centro.normal, config.suelo, 1), 2);
  if (centro.nivel === 0) return suyo;
  const llega = entre((total - config.umbral) / (100 - config.umbral), 0, 1);
  return suyo + maximoDelCentro(economia) * llega;
}

/** El que ya tenía un país al empezar; null si no era un centro. */
function centroInicial(partida: Partida, pais: string): CentroFinanciero | null {
  const { banca, economia } = partida.paises[pais] as PaisConDatos & { banca: Banca };
  const d = config.de2010;
  const fuera = sumar(banca.bancos, (b) => b.exterior) / economia.pib;
  const tamano =
    (config.iniciales as Partial<Record<string, number>>)[pais] ??
    entre(d.porFuera * (fuera - d.fueraNormal), 0, d.maximo);
  return tamano < d.minimo ? null : nuevoCentro(partida, pais, tamano);
}
function nuevoCentro(partida: Partida, pais: string, tamano: number): CentroFinanciero {
  const atractivo = atractivoDe(partida, pais, 0);
  return {
    nivel: 0,
    tamano,
    maximo: tamano,
    raiz: tamano,
    normal: Math.max(1, atractivo.total),
    fijo: puntosFijos(atractivo),
    empleos: 0,
    coste: 0,
  };
}

/** El centro financiero de un país como está hoy (una copia); si no tiene, uno vacío. */
export function centroDe(partida: Partida, pais: string): CentroFinanciero {
  const { centro } = partida.paises[pais]!.banca!;
  const suyo = centro === undefined ? centroInicial(partida, pais) : centro;
  return suyo ? { ...suyo } : nuevoCentro(partida, pais, 0);
}

/** Antes de cada mes: los que ya lo eran en 2010, y lo que cambia de los impuestos y los rivales. */
export function ponerAlDiaElCentro(partida: Partida, pais: string): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return;
  const { banca } = estado;
  if (banca.centro === undefined) banca.centro = centroInicial(partida, pais);
  if (banca.centro) banca.centro.fijo = puntosFijos(atractivoDe(partida, pais));
}

/** Llegan o se van bancos de fuera: `cambio`, en tanto por uno de la economía. */
function cambiarTamano(
  centro: CentroFinanciero,
  banca: Banca,
  economia: EconomiaPais,
  cambio: number,
): void {
  const suyo = economia.sectores.otrosServicios;
  if (!(suyo.valor > 0) || cambio === 0) return;
  const dinero = cambio * economia.pib;
  centro.empleos += instalarEnSector(
    economia,
    'otrosServicios',
    dinero / suyo.valor,
    config.empleo,
  );
  centro.tamano = Math.max(0, centro.tamano + cambio);
  const total = sumar(banca.bancos, prestadoEnCasa);
  for (const b of banca.bancos) {
    const cuota = total > 0 ? prestadoEnCasa(b) / total : 0;
    b.exterior = Math.max(0, b.exterior + config.exterior * dinero * cuota);
  }
  banca.vivienda.precio *= Math.max(0.5, 1 + config.vivienda * cambio);
}

/** Lo que cuesta al Estado cada año (tanto por uno de la economía). */
export function costeDelCentro({ nivel, tamano }: Pick<CentroFinanciero, 'nivel' | 'tamano'>) {
  const { promocion, rebaja } = condiciones(nivel);
  return promocion + rebaja * config.impuesto * (config.bancaDelPais + tamano);
}

/** Un mes del centro financiero. Devuelve lo que gana (o le cuesta) al Estado, en dólares de 2010. */
export function mesDelCentro(banca: Banca, economia: EconomiaPais): number {
  const { centro } = banca;
  if (!centro) return 0;
  const falta = metaDelCentro(centro, banca, economia) - centro.tamano;
  cambiarTamano(centro, banca, economia, (falta * (falta > 0 ? config.sube : config.baja)) / 12);
  centro.maximo = Math.max(centro.maximo, centro.tamano);
  const coste = (costeDelCentro(centro) * economia.pib) / 12;
  centro.coste += coste;
  return -coste || 0;
}

/** Una crisis de fuera: parte de los bancos extranjeros cierra. `golpe`: lo perdido sobre el capital. */
export function golpearCentro(banca: Banca, economia: EconomiaPais, golpe: number): void {
  const { centro } = banca;
  if (!centro || !(centro.tamano > 0)) return;
  const parte = Math.min(config.maximoContagio, config.contagio * golpe);
  cambiarTamano(centro, banca, economia, -parte * centro.tamano);
}

/** Si se ha ido una parte grande, es noticia (y se vuelve a contar desde ahí). */
export function anotarHuida(partida: Partida, pais: string, fecha: string): void {
  const centro = partida.paises[pais]?.banca?.centro;
  if (!centro || centro.maximo < config.contar) return;
  const perdido = 1 - centro.tamano / centro.maximo;
  if (perdido < config.noticia) return;
  const nota = anotarDecision(partida, pais, 'centroHuye', { fecha });
  nota.parte = Math.round(100 * perdido);
  centro.maximo = centro.tamano;
}

/** Por qué no se puede cambiar lo que se ofrece, o null si se puede. */
export function impedimentoCentro(
  partida: Partida,
  pais: string,
  nivel: number,
): 'sinBancos' | 'igual' | 'espera' | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca?.bancos.length || !NIVELES.includes(nivel)) {
    return 'sinBancos';
  }
  const { centro } = estado.banca;
  if ((centro?.nivel ?? 0) === nivel) return 'igual';
  return centro?.desde && partida.fecha < centro.desde ? 'espera' : null;
}

/** La popularidad que cuesta (o devuelve) pasar de un nivel a otro. */
export const popularidadDelCentro = (antes: number, ahora: number): number => {
  const cambio = condiciones(ahora).popularidad - condiciones(antes).popularidad;
  return cambio < 0 ? cambio : cambio / 3;
};

/** El Gobierno cambia lo que ofrece a los bancos de fuera. Devuelve si ha hecho algo. */
export function ofrecer(partida: Partida, pais: string, nivel: number): boolean {
  if (impedimentoCentro(partida, pais, nivel)) return false;
  const banca = partida.paises[pais]!.banca!;
  const centro = centroDe(partida, pais);
  const popularidad = popularidadDelCentro(centro.nivel, nivel);
  banca.centro = { ...centro, nivel, desde: sumarMeses(partida.fecha, config.meses) };
  const nota = anotarDecision(partida, pais, 'centroFinanciero', {
    fecha: partida.fecha,
    popularidad: Math.round(10 * popularidad) / 10 || 0,
  });
  nota.nivel = nivel;
  return true;
}

/** Los mayores centros del mundo (dólares al año), de más a menos. */
export function mayoresCentros(
  partida: Partida,
): { pais: string; dinero: number; nivel: number }[] {
  return Object.entries(partida.paises)
    .flatMap(([pais, estado]) => {
      if (!estado.banca || !conDatos(estado)) return [];
      const { tamano, nivel } = centroDe(partida, pais);
      return tamano > 0 ? [{ pais, dinero: tamano * pibNominal(estado.economia), nivel }] : [];
    })
    .sort((a, b) => b.dinero - a.dinero);
}

/** Lo que hace la IA cada mes: intenta atraer bancos si puede, y lo deja si va mal. */
export function centroComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return;
  const { ia } = config;
  const { economia, presupuesto, mercado, banca } = estado;
  const prisa = mercado?.cerrado || saldo(presupuesto) / pibNominal(economia) < -ia.deficit;
  const nivel = banca.centro?.nivel ?? 0;
  if (nivel > 0) {
    if (!azar.probabilidad(ia.dejar)) return;
    const va = atractivoDe(partida, pais).total > config.umbral;
    if (prisa || !va) ofrecer(partida, pais, 0);
    return;
  }
  const pequeno = economia.pib < ia.pequeno * 1e9;
  if (prisa || !azar.probabilidad(pequeno ? 2 * ia.probar : ia.probar)) return;
  // (Un mal ministerio lo intenta aunque no vaya a funcionar.)
  const elegido = pequeno && azar.probabilidad(0.5) ? 2 : 1;
  const llega = atractivoDe(partida, pais, elegido).total > config.umbral + ia.margen;
  const seEquivoca = ia.error * (1 - servicioDe(estado, 'economia') / 100);
  if (llega || azar.probabilidad(seEquivoca)) {
    ofrecer(partida, pais, elegido);
  }
}
