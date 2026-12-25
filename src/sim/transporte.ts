/**
 * El transporte (Fase 44, GDD 6.5): lo conectada que está cada región con las redes de carretera, tren, metro,
 * puertos y aeropuertos, y con sus vecinas; los enlaces nuevos entre dos regiones, que paga el Estado o hace una
 * empresa a cambio de peajes; y lo que notan la producción y la renta. Lo que hay y cómo está se guarda con las
 * demás infraestructuras (infraestructuras.ts); los parámetros, en config/transporte.json. Motor puro.
 */
import config from './config/transporte.json';
import obras from './config/obras-publicas.json';
import { golpear, pibNominal } from './economia';
import {
  conInfraestructuras,
  costeDeConstruir,
  enlacesDe,
  INFRA,
  mismoEnlace,
  paisDe,
  ponerLoNuevo,
  porRegiones,
  zonasDe,
  type Concesion,
  type EnlaceDeHoy,
  type ImpedimentoObra,
  type InfraCompleta,
  type InfraRegional,
  type ObraInfra,
  type TipoInfra,
} from './infraestructuras';
import type { Partida } from './partida';
import { pasosDe, TIPOS_ENLACE, type TipoEnlace } from './red';

const C = config.conexion;
const T = config.trafico;
const E = config.efectos;
const P = config.peajes;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

export const esEnlace = (tipo: TipoInfra): tipo is TipoEnlace => !!INFRA[tipo].enlace;
/** Los tipos que dan conexión y no unen dos regiones. */
const DE_REGION = ['carreteras', 'metro', 'puertos', 'aeropuertos'] as const;

// ── Lo conectada que está cada región ──

/** Lo bien que va lo que hay en una región: su estado y si cabe quien lo usa (alrededor de 1). */
const comoVa = (r: InfraRegional): number =>
  r.cap > 0
    ? entre(r.estado / C.estado, 0.15, 1.15) * entre(1 / Math.max(0.5, r.llenas), 0.5, 1)
    : 0;

/** La parte de lo que produce el país que sale de cada región. */
function produccion(estado: InfraCompleta): number[] {
  const { territorio } = estado;
  if (!territorio) return [1];
  const suyas = Object.values(territorio.regiones).map((r) => r.hab * r.renta);
  const total = suma(suyas) || 1;
  return suyas.map((n) => n / total);
}

/** Lo conectada que está cada región del país, de 0 a 100, en su orden. */
export function conexiones(estado: InfraCompleta): number[] {
  const zonas = zonasDe(estado);
  const donde = new Map(zonas.map((id, k) => [id, k]));
  const parte = produccion(estado);
  const [minima, mas] = C.vecina as [number, number];
  const puntos = zonas.map(() => 0);
  const va = {} as Record<TipoInfra, number[]>;
  for (const tipo of [...DE_REGION, ...TIPOS_ENLACE]) {
    va[tipo] = porRegiones(estado, tipo).map(comoVa);
  }
  for (const tipo of DE_REGION) va[tipo].forEach((n, k) => (puntos[k]! += C[tipo] * n));
  for (const { a, b, hay, peajes } of enlacesDe(estado)) {
    const [i, j] = [donde.get(a)!, donde.get(b)!];
    for (const tipo of hay) {
      const vale = C[tipo] * (peajes.includes(tipo) ? C.peaje : 1);
      puntos[i]! += vale * va[tipo][i]! * (minima + mas * Math.sqrt(parte[j]!));
      puntos[j]! += vale * va[tipo][j]! * (minima + mas * Math.sqrt(parte[i]!));
    }
  }
  for (const { region, hay } of pasosDe(paisDe(estado, zonas), zonas)) {
    const k = donde.get(region);
    if (k === undefined) continue;
    for (const tipo of hay) puntos[k]! += C[tipo] * C.frontera * va[tipo][k]!;
  }
  return puntos.map((n) => decimas(100 * (1 - Math.exp(-n / C.satura))));
}

/** La media del país, según la gente que vive en cada región. */
export function mediaDelPais(
  { territorio }: Pick<InfraCompleta, 'territorio'>,
  valores: readonly number[],
): number {
  if (!territorio) return valores[0] ?? 0;
  const hab = Object.values(territorio.regiones).map((r) => r.hab);
  return suma(hab.map((n, k) => n * (valores[k] ?? 0))) / Math.max(1, suma(hab));
}

/** Pone lo conectada que estaba cada región a los países que no lo tienen. */
export function ponerConexion({ paises }: Pick<Partida, 'paises'>): void {
  for (const estado of Object.values(paises)) {
    if (!conInfraestructuras(estado) || estado.infraestructuras.conexion) continue;
    const hoy = conexiones(estado);
    estado.infraestructuras.conexion = { de2010: hoy, ahora: [...hoy], puesto: 0 };
  }
}

/** Vuelve a mirar lo conectadas que están (cada mes en el país del jugador; en los demás, cada enero). */
export function mirarConexion(estado: InfraCompleta): void {
  const { conexion } = estado.infraestructuras;
  if (conexion) conexion.ahora = conexiones(estado);
}

/** Lo que notan cada mes la producción del país y la renta de cada región. */
export function notarConexion(estado: InfraCompleta): void {
  const { infraestructuras: i, territorio, economia } = estado;
  const { conexion } = i;
  if (!conexion) return;
  const cambio = conexion.ahora.map((n, k) => n - (conexion.de2010[k] ?? n));
  const media = mediaDelPais(estado, cambio);
  const meta = (E.produccion * media) / 100;
  const puesto =
    Math.round(1e7 * (conexion.puesto + (meta - conexion.puesto) / (12 * E.anios))) / 1e7;
  if (Math.abs(puesto - conexion.puesto) > 2e-7) {
    golpear(economia, {
      capital: 0,
      productividad: (1 + puesto) / (1 + conexion.puesto) - 1,
      trabajo: 0,
    });
    conexion.puesto = puesto;
    // (Y se vende más fuera.)
    economia.conexion = Math.round((1e6 * puesto * E.ventas) / E.produccion) / 1e6;
  }
  if (!territorio) return;
  Object.values(territorio.regiones).forEach((r, k) => {
    const suyo = cambio[k]! - media;
    if (Math.abs(suyo) > 0.2) r.renta *= 1 + (E.renta * suyo) / 100 / 12;
  });
}

// ── Un enlace nuevo ──

/** Dos regiones y lo que las une. */
export interface PedidoEnlace {
  tipo: TipoEnlace;
  a: string;
  b: string;
}
const buscar = (enlaces: readonly EnlaceDeHoy[], a: string, b: string): EnlaceDeHoy | undefined =>
  enlaces.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));

export const enlaceEntre = (estado: InfraCompleta, a: string, b: string): EnlaceDeHoy | undefined =>
  buscar(enlacesDe(estado), a, b);

/** Los que usarán un enlace nuevo, frente a los que caben (1, lleno), si no hay peaje. */
export function traficoPrevisto(estado: InfraCompleta, { tipo, a, b }: PedidoEnlace): number {
  const { territorio, economia } = estado;
  const enlaces = enlacesDe(estado);
  const suyo = buscar(enlaces, a, b);
  if (!territorio || !suyo) return 0;
  const { regiones } = territorio;
  const porHabitante =
    pibNominal(economia) / Math.max(1, suma(Object.values(regiones).map((r) => r.hab)));
  // (En millones de habitantes, y más si producen mucho.)
  const masa = (id: string): number => {
    const r = regiones[id]!;
    return (r.hab / 1e6) * Math.sqrt((porHabitante * r.renta) / 3e4);
  };
  const alcance = (id: string, otra: string): number =>
    masa(id) +
    T.alcance *
      suma(
        enlaces
          .filter((e) => e.hay.includes(tipo) && (e.a === id || e.b === id))
          .map((e) => (e.a === id ? e.b : e.a))
          .filter((x) => x !== otra)
          .map(masa),
      );
  const une = Math.sqrt(alcance(a, b) * alcance(b, a)) / (suyo.km / 100) ** T.distancia;
  const [min, max] = T.limites as [number, number];
  return entre(T[tipo] * une, min, max);
}

/** Por qué no se puede hacer un enlace; null si se puede. */
export function impedimentoEnlace(
  estado: InfraCompleta,
  pedido: PedidoEnlace,
  paga: 'estado' | 'empresa' = 'estado',
): ImpedimentoObra | null {
  const { tipo, a, b } = pedido;
  const { infraestructuras: i } = estado;
  const suyo = enlaceEntre(estado, a, b);
  if (!suyo) return 'sinVecina';
  if (suyo.hay.includes(tipo)) return 'yaHay';
  if (
    i.obras.some((o) => o.hasta && mismoEnlace({ a: o.region, b: o.hasta, tipo }, a, b, o.tipo))
  ) {
    return 'enObras';
  }
  const { ministerio } = INFRA[tipo];
  if (i.obras.filter((o) => INFRA[o.tipo].ministerio === ministerio).length >= obras.cola.maximo) {
    return 'demasiadas';
  }
  if (paga === 'empresa' && !loHariaUnaEmpresa(estado, tipo, traficoPrevisto(estado, pedido))) {
    return 'sinEmpresa';
  }
  return null;
}
/** Si a una empresa le salen las cuentas con los que lo usarán. */
export const loHariaUnaEmpresa = (
  { mercado }: Pick<InfraCompleta, 'mercado'>,
  tipo: TipoInfra,
  usan: number,
): boolean => P.tipos.includes(tipo) && !mercado?.quiebra && usan * T.peaje >= P.minimo;

/** Lo que cambia la conexión de cada región con una obra terminada (o con algo cerrado). */
export function conexionTras(
  estado: InfraCompleta,
  obra: Pick<ObraInfra, 'tipo' | 'region' | 'hasta' | 'plazas' | 'paga' | 'usan'>,
): { region: string; antes: number; ahora: number }[] {
  const copia = { ...estado, infraestructuras: structuredClone(estado.infraestructuras) };
  ponerLoNuevo(copia, { clase: 'construir', ritmo: 'normal', ...obra } as ObraInfra);
  return comparar(estado, copia);
}
/** Lo que cambia la conexión de cada región entre dos momentos: las que cambian algo, de más a menos. */
export function comparar(
  antes: InfraCompleta,
  despues: InfraCompleta,
): { region: string; antes: number; ahora: number }[] {
  const [a, b] = [conexiones(antes), conexiones(despues)];
  return zonasDe(antes)
    .map((region, k) => ({ region, antes: a[k]!, ahora: b[k]! }))
    .filter((r) => Math.abs(r.ahora - r.antes) >= 0.1)
    .sort((x, y) => Math.abs(y.ahora - y.antes) - Math.abs(x.ahora - x.antes));
}

/** Los meses que se tarda en hacer un enlace. */
export const mesesDeEnlace = (tipo: TipoEnlace, km: number): number =>
  Math.round(INFRA[tipo].meses * (config.meses.base + km / config.meses.km));

/** Los puntos de popularidad de un enlace, al empezar y al inaugurarlo. */
export function gustoDelEnlace(
  estado: InfraCompleta,
  a: string,
  b: string,
  usan: number,
  paga?: 'empresa',
): [number, number] {
  const cuenta =
    (0.2 + 0.8 * parteDe(estado, a, b) ** 0.5) *
    entre(0.35 + 1.1 * usan, 0.35, 1.3) *
    (paga ? config.gusta.peaje : 1);
  return [decimas(config.gusta.puntos[0]! * cuenta), decimas(config.gusta.puntos[1]! * cuenta)];
}
/** La parte de los habitantes del país que vive en esas regiones. */
export function parteDe(
  { territorio }: Pick<InfraCompleta, 'territorio'>,
  ...ids: string[]
): number {
  if (!territorio) return 1;
  const total = suma(Object.values(territorio.regiones).map((r) => r.hab)) || 1;
  return suma(ids.map((id) => territorio.regiones[id]?.hab ?? 0)) / total;
}

// ── Cerrar un enlace ──

/** Lo que se ahorra al año y lo que disgusta cerrar un enlace; null si no se puede. */
export function condicionesDeCerrarEnlace(
  estado: InfraCompleta,
  { tipo, a, b }: PedidoEnlace,
): { km: number; ahorra: number; popularidad: number } | null {
  const suyo = enlaceEntre(estado, a, b);
  if (!suyo?.hay.includes(tipo) || suyo.peajes.includes(tipo)) return null;
  const { conserva } = estado.infraestructuras;
  const filas = porRegiones(estado, tipo).filter((r) => r.region === a || r.region === b);
  const usan = suma(filas.map((r) => r.llenas)) / Math.max(1, filas.length);
  return {
    km: suyo.km,
    ahorra: Math.round(
      costeDeConstruir(estado, tipo, suyo.km) *
        (INFRA[tipo].mantiene * conserva[tipo] + obras.mantener),
    ),
    popularidad: -decimas(
      config.gusta.cerrar *
        (0.2 + 0.8 * parteDe(estado, a, b) ** 0.5) *
        entre(0.4 + usan, 0.4, 1.5),
    ),
  };
}
/** Quita un enlace: la mitad de sus kilómetros en cada región. */
export function quitarEnlace(
  estado: Pick<InfraCompleta, 'infraestructuras' | 'territorio'>,
  { tipo, a, b }: PedidoEnlace,
  km: number,
  deEmpresa = false,
): void {
  const { infraestructuras: i } = estado;
  const zonas = zonasDe(estado);
  const red = i.redes[tipo];
  for (const id of [a, b]) {
    const k = zonas.indexOf(id);
    if (k < 0) continue;
    const quita = Math.min(km / 2, red.cap[k]!);
    red.cap[k] = Math.round(100 * (red.cap[k]! - quita)) / 100;
    red.propias ??= zonas.map(() => 0);
    red.propias[k] = Math.round(100 * (red.propias[k]! - quita)) / 100;
  }
  if (deEmpresa) red.empresa = Math.max(0, (red.empresa ?? 0) - km);
  i.enlaces = [
    ...(i.enlaces ?? []).filter((e) => !mismoEnlace(e, a, b, tipo)),
    { a, b, tipo, cerrado: true },
  ];
}

// ── Las empresas con peaje ──

/** Lo que le falta por cobrar a una empresa (dólares de cuando se hizo). */
export function pendienteDe({ coste, desde, acaba }: Concesion, fecha: string): number {
  const anio = (x: string): number => Number(x.slice(0, 4)) + (Number(x.slice(5, 7)) - 1) / 12;
  return coste * entre((anio(acaba) - anio(fecha)) / Math.max(1, anio(acaba) - anio(desde)), 0, 1);
}
/** Lo que cuesta quedarse con lo que explota una empresa. */
export const costeDeRescatar = (c: Concesion, fecha: string): number =>
  Math.round(pendienteDe(c, fecha) * (c.crisis ? P.rescateBarato : P.rescate));

/** Los que usan hoy lo que explota una empresa (1: lleno). */
export function usoDe({ infraestructuras: i }: InfraCompleta, c: Concesion): number {
  return c.usan * (i.usan[c.tipo] / Math.max(1, c.van));
}

/** Pasa al Estado: sin peajes, y lo conserva él. */
export function pasarAlEstado({ infraestructuras: i }: InfraCompleta, c: Concesion): void {
  const red = i.redes[c.tipo];
  red.empresa = Math.max(0, (red.empresa ?? 0) - c.plazas);
  if (!red.empresa) delete red.empresa;
  i.enlaces = i.enlaces?.map((e) => {
    if (!c.hasta || !mismoEnlace(e, c.region, c.hasta, c.tipo)) return e;
    return { a: e.a, b: e.b, tipo: e.tipo };
  });
  i.concesiones = i.concesiones?.filter((x) => x !== c);
  if (i.concesiones?.length === 0) delete i.concesiones;
}

// ── Lo que hace la IA ──

/** El enlace que más falta hace a un país; null si ninguno merece la pena. */
export function elEnlaceQueFalta(estado: InfraCompleta, renta: number): PedidoEnlace | null {
  const { territorio, demografia } = estado;
  if (!territorio) return null;
  const [rica, grande] = config.ia.altaVelocidad as [number, number];
  const gente = suma(demografia.h) + suma(demografia.m);
  const tipos = TIPOS_ENLACE.filter(
    (tipo) => tipo !== 'altaVelocidad' || (renta >= 1000 * rica && gente >= 1e6 * grande),
  );
  let mejor: { pedido: PedidoEnlace; usan: number } | null = null;
  for (const { a, b, hay } of enlacesDe(estado)) {
    for (const tipo of tipos) {
      if (hay.includes(tipo)) continue;
      const pedido = { tipo, a, b };
      const usan = traficoPrevisto(estado, pedido);
      if (usan < config.ia.minimo || (mejor && usan <= mejor.usan)) continue;
      if (!impedimentoEnlace(estado, pedido)) mejor = { pedido, usan };
    }
  }
  return mejor?.pedido ?? null;
}
