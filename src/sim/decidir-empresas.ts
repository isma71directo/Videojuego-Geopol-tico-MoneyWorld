/**
 * Lo que se decide sobre las grandes empresas (Fase 54): comprar o vender una parte, quitárselas a sus dueños sin pagar,
 * mandar algo a las del Estado, crear una pública y qué hacer con una que se queda sin dinero. Lo grande se vota. Los
 * demás países también lo hacen, y a veces se equivocan. El motor está en src/sim/empresas.ts. Sin interfaz.
 */
import { avisar, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/empresas.json';
import { anotarDecision, type ResultadoLey, type TipoDecision } from './decisiones-ia';
import { cambiarConfianza, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  apuntarGastoEmpresas,
  bautizar,
  cerrar,
  conEmpresas,
  cuantasCaben,
  cuentasDe,
  cuentasDeEmpresa,
  deSector,
  gestionDelEstado,
  loQueCobra,
  mandaEnElla,
  mesDeEmpresas,
  mirarEmpresas,
  ORDENES_EMPRESA,
  PARTES,
  pesoDelEstado,
  RAMAS_CON_EMPRESA,
  rentaDelPais,
  tieneEmpresas,
  trimestreDeEmpresas,
  type ConEmpresas,
  type Creando,
  type Empresa,
  type OrdenEmpresa,
} from './empresas';
import { dondeEsta, factoresDelPlan, mejorRegion, saleDe, type FactorPlan } from './industria';
import { zonasDe } from './infraestructuras';
import type { FactorAtractivo } from './atractivo';
import type { Oferta, RespuestaOperacion } from './inversores';
import { nuevoId, parteDe } from './traslados';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import { encajeDe, sitioDeRama, valoresDeRamas, type Rama } from './ramas';
import { gustoDelPlan, TAMANOS_PLAN, type TamanoPlan } from './regiones';

const { vale: V, crear: K, crisis: C, quitar: Q, ia: I, voto: W } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
const RESULTADOS: readonly ResultadoLey[] = ['bien', 'regular', 'mal'];
const signo = (n: number, maximo: number): number => decimas(entre(n, -maximo, maximo));

/** Lo que se vota si es grande: cambiar la parte del Estado en una empresa o crear una pública. */
export type PideEmpresa =
  | { hace: 'parte'; id: string; parte: number; paga: boolean }
  | { hace: 'crea'; rama: Rama; region: string; tamano: TamanoPlan };
export const SALIDAS = ['prestar', 'entrar', 'comprador', 'caer'] as const;
export type SalidaCrisis = (typeof SALIDAS)[number];
export type AccionEmpresas =
  | { pide: PideEmpresa }
  | { orden: { id: string; orden: OrdenEmpresa | null } }
  | { crisis: SalidaCrisis };

/** Lo que se cuenta en las noticias de una empresa. */
export interface HechoEmpresa {
  rama: Rama;
  region: string;
  nombre?: string;
  forma?: number;
  /** La parte del Estado, antes y ahora, y si se ha pagado. */
  partes?: [antes: number, ahora: number];
  paga?: boolean;
  orden?: OrdenEmpresa | null;
  salida?: SalidaCrisis;
  /** Los empleos que da, que se salvan o que se pierden. */
  empleos?: number;
  /** Lo que gana al año (dólares). */
  gana?: number;
  /** Lo que se cobra al vender (dólares). */
  venta?: number;
  tamano?: TamanoPlan;
  sale?: ResultadoLey;
  // La inversión de fuera y las fusiones (Fase 55, src/sim/decidir-inversores.ts).
  /** Cuál es, el país de sus dueños, al que se va o el que elige, y por qué. */
  id?: string;
  de?: string;
  a?: string;
  motivo?: FactorAtractivo;
  /** Lo que se multiplica el riesgo de que se vaya, según lo que gana con irse. */
  tienta?: number;
  /** Lo que se le ofrece, lo que se decide y la otra empresa de una operación. */
  oferta?: Oferta;
  respuesta?: RespuestaOperacion;
  otra?: { nombre: string; forma: number };
  /** Lo que invierte (dólares). */
  invierte?: number;
}
export const deEmpresa = ({ rama, region, nombre, forma, de }: Empresa): HechoEmpresa => ({
  rama,
  region,
  nombre,
  forma,
  ...(de ? { de } : {}),
});
const suya = (estado: ConEmpresas, id: string): Empresa | undefined =>
  estado.empresas.lista.find((e) => e.id === id);
/** El tamaño de una empresa en la economía: 1, si vende el 1 % de lo que produce el país. */
export const pesa = (estado: ConEmpresas, ventas: number): number =>
  Math.sqrt((100 * ventas) / Math.max(1, estado.economia.pib));
/** De 0 (país pobre) a 1 (rico). */
const riqueza = (estado: ConEmpresas): number => entre(rentaDelPais(estado) / 35000, 0.05, 1);

// ── Comprar, vender y quitar ──

export type ImpideParte = 'igual' | 'pronto' | 'crisis' | 'noVale';
export interface PrevisionParte {
  no: ImpideParte | null;
  /** Desde cuándo se puede, si es pronto. */
  desde?: string;
  seVota: boolean;
  /** Lo que se paga en total o, si es negativo, lo que se cobra (dólares corrientes), y los meses en que se paga. */
  coste: number;
  meses: number;
  /** Lo que cobraría (o pondría) el Estado al año, ahora y después (dólares corrientes). */
  cobra: [ahora: number, luego: number];
  /** ¿Manda el Estado, ahora y después? */
  manda: [ahora: boolean, luego: boolean];
  /** Los empleos que cambian al cabo de un tiempo. */
  empleos: number;
  popularidad: number;
  /** Los puntos que sube la prima de riesgo y los que cambia la confianza de las empresas. */
  prima: number;
  confianza: number;
}
export function preverParte(
  partida: Pick<Partida, 'paises' | 'fecha'>,
  pais: string,
  { id, parte, paga }: { id: string; parte: number; paga: boolean },
  fecha = partida.fecha,
): PrevisionParte | null {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado)) return null;
  const e = suya(estado, id);
  if (!e || !PARTES.includes(parte)) return null;
  const { nivelPrecios, pib } = estado.economia;
  const cuentas = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  const era = e.estado ?? 0;
  const cambia = parte - era;
  const manda: [boolean, boolean] = [mandaEnElla(e), mandaEnElla({ estado: parte })];
  const sinPagar = cambia > 0 && !paga;
  const prima = V.prima + (manda[1] && !manda[0] ? V.control : 0);
  const coste =
    cambia > 0
      ? sinPagar
        ? 0
        : cambia * cuentas.vale * (1 + prima)
      : cambia * cuentas.vale * V.vende;
  const tamano = pesa(estado, cuentas.ventas);
  const rico = riqueza(estado);
  const pierde = cuentas.gana < 0;
  const popularidad =
    cambia > 0
      ? tamano * cambia * config.comprar.popularidad * (1.1 - 0.7 * rico) -
        (sinPagar ? tamano * Q.popularidad * (1.7 * rico - 0.5) * cambia : 0)
      : // (Vender una empresa que pierde dinero molesta menos.)
        tamano * cambia * config.vender.popularidad * (pierde ? 0.4 : 1);
  const pronto = e.cambio ? sumarMeses(e.cambio, config.espera) : '';
  const no: ImpideParte | null =
    estado.empresas.crisis?.id === id
      ? 'crisis'
      : Math.abs(cambia) < 1e-9
        ? 'igual'
        : pronto > fecha
          ? 'pronto'
          : null;
  return {
    no,
    ...(no === 'pronto' ? { desde: pronto } : {}),
    seVota: estado.camara?.vota === true && (sinPagar || Math.abs(coste) > config.vota * pib),
    coste: coste * nivelPrecios,
    meses: cambia > 0 && !sinPagar ? config.plazo : 0,
    cobra: [cuentas.cobra * nivelPrecios, loQueCobra(cuentas.gana, parte) * nivelPrecios],
    manda,
    empleos: manda[0] && !manda[1] ? Math.round(cuentas.empleos * config.vender.plantilla) : 0,
    popularidad: signo(popularidad, 6),
    prima: sinPagar ? decimas(Q.prima * tamano * (1 + rico) * cambia) : 0,
    confianza: decimas(
      sinPagar
        ? -Q.confianza * tamano * cambia
        : cambia > 0
          ? manda[1] && !manda[0]
            ? -config.comprar.confianza * tamano
            : 0
          : config.vender.confianza * tamano * -cambia,
    ),
  };
}
function cambiarParte(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  pide: { id: string; parte: number; paga: boolean },
  fecha: string,
): Acontecimiento | null {
  const p = preverParte(partida, pais, pide, fecha);
  const e = suya(estado, pide.id);
  if (!p || !e || p.no) return null;
  const { empresas: x, economia } = estado;
  const antes = e.estado ?? 0;
  const { empleos, gana } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  if (pide.parte) e.estado = pide.parte;
  else delete e.estado;
  // (Toda del Estado: deja de ser de fuera y se acaba su trato especial.)
  if (pide.parte >= 1) {
    delete e.de;
    delete e.trato;
  }
  e.cambio = fecha;
  if (p.manda[1]) delete e.meta;
  else {
    delete e.orden;
    delete e.ordenada;
    // (Los nuevos dueños recortan plantilla y ganan algo más.)
    if (p.manda[0]) {
      e.meta = config.vender.plantilla;
      e.ajuste = (e.ajuste ?? 0) + 0.01;
    }
  }
  if (p.coste > 0) {
    const coste = Math.round(p.coste / economia.nivelPrecios);
    (x.pagos ??= []).push({ id: e.id, coste, meses: p.meses, quedan: p.meses });
  } else if (p.coste < 0) estado.tesoreria -= p.coste;
  const quitada = pide.parte > antes && !pide.paga;
  if (quitada) e.conflicto = sumarMeses(fecha, Q.meses);
  if (estado.mercado && p.prima) estado.mercado.recargo += p.prima;
  if (p.confianza) {
    economia.confianzaEmpresas = entre(economia.confianzaEmpresas + p.confianza, 20, 160);
  }
  apuntarGastoEmpresas(pais, estado);
  const tipo: TipoDecision = quitada
    ? 'empresaQuitada'
    : pide.parte > antes
      ? 'empresaComprada'
      : 'empresaVendida';
  return anotarDecision(partida, pais, tipo, {
    fecha,
    popularidad: p.popularidad,
    ...(p.coste > 0 ? { coste: p.coste } : {}),
    empresa: {
      ...deEmpresa(e),
      partes: [antes, pide.parte],
      ...(p.coste < 0 ? { venta: Math.round(-p.coste) } : {}),
      empleos,
      gana: Math.round(gana * economia.nivelPrecios),
    },
  });
}

// ── Las órdenes ──

export interface PrevisionOrden {
  /** Desde cuándo se puede cambiar, si es pronto. */
  desde: string | null;
  /** Lo que ganaría al año, ahora y con la orden (dólares corrientes), y lo que cobraría o pondría el Estado. */
  gana: [ahora: number, luego: number];
  cobra: [ahora: number, luego: number];
  empleos: number;
  /** Lo que bajan (o suben) los precios de lo que vende, y lo que crece al año (tanto por uno). */
  precios: number;
  crece: number;
  popularidad: number;
}
export function preverOrden(
  partida: Pick<Partida, 'paises' | 'fecha'>,
  pais: string,
  id: string,
  orden: OrdenEmpresa | null,
): PrevisionOrden | null {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado)) return null;
  const e = suya(estado, id);
  if (!e || !mandaEnElla(e)) return null;
  const { nivelPrecios } = estado.economia;
  const { ventas, gana, cobra, empleos } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  const nada = { margen: 0, plantilla: 0, crece: 0, precios: 0, gusta: 0 };
  const era = e.orden ? config.ordenes[e.orden] : nada;
  const va = orden ? config.ordenes[orden] : nada;
  const luego = gana + ventas * (va.margen - era.margen);
  const desde = e.ordenada ? sumarMeses(e.ordenada, config.ordenar.espera) : '';
  return {
    desde: desde > partida.fecha ? desde : null,
    gana: [gana * nivelPrecios, luego * nivelPrecios],
    cobra: [cobra * nivelPrecios, loQueCobra(luego, e.estado ?? 0) * nivelPrecios],
    empleos: Math.round((empleos / (1 + (e.plantilla ?? 0))) * (va.plantilla - era.plantilla)),
    precios: -(va.precios - era.precios),
    crece: va.crece,
    popularidad: signo((va.gusta - era.gusta) * pesa(estado, ventas), 4),
  };
}
function ordenar(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  { id, orden }: { id: string; orden: OrdenEmpresa | null },
  fecha: string,
): Acontecimiento | null {
  const e = suya(estado, id);
  if (orden !== null && !ORDENES_EMPRESA.includes(orden)) return null;
  const p = preverOrden(partida, pais, id, orden);
  if (!e || !p || p.desde || (e.orden ?? null) === orden || estado.empresas.crisis?.id === id)
    return null;
  if (orden) e.orden = orden;
  else delete e.orden;
  e.ordenada = fecha;
  return anotarDecision(partida, pais, 'ordenEmpresa', {
    fecha,
    popularidad: p.popularidad,
    empresa: { ...deEmpresa(e), orden, empleos: p.empleos, gana: Math.round(p.gana[1]) },
  });
}

// ── Crear una empresa pública ──

export type ImpideCrear = 'sector' | 'region' | 'obras';
export interface PrevisionCrear {
  no: ImpideCrear | null;
  seVota: boolean;
  /** Lo que cuesta al año y en total (dólares corrientes), y los años que tarda en abrir. */
  anual: number;
  total: number;
  anios: number;
  nota: number;
  factores: [factor: FactorPlan, puntos: number][];
  sale: Record<ResultadoLey, number>;
  /** Según salga: lo que produciría y lo que ganaría al año después de los primeros años, y los empleos. */
  produce: Record<ResultadoLey, number>;
  gana: Record<ResultadoLey, number>;
  empleos: Record<ResultadoLey, number>;
  popularidad: number;
}
/** Las que se están creando y las que ya se han creado en ese sector no impiden otra, pero sí tener muchas a la vez. */
export function impideCrear(
  estado: ConEmpresas,
  { rama, region }: { rama: Rama; region: string },
): ImpideCrear | null {
  if (!tieneEmpresas(rama)) return 'sector';
  if (!zonasDe(estado).includes(region)) return 'region';
  // (Las que abren las empresas de fuera no cuentan.)
  return (estado.empresas.obras ?? []).filter((o) => !o.deFuera).length >= K.maximo
    ? 'obras'
    : null;
}
export function preverCrear(
  partida: Pick<Partida, 'paises' | 'fecha'>,
  pais: string,
  pide: { rama: Rama; region: string; tamano: TamanoPlan },
  fecha = partida.fecha,
): PrevisionCrear | null {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado) || !tieneEmpresas(pide.rama) || !TAMANOS_PLAN.includes(pide.tamano))
    return null;
  const { economia } = estado;
  const { valor, cuesta, anios } = K.tamanos[pide.tamano];
  const quiere = valor * economia.pib;
  const { nota, factores } = factoresDelPlan(estado, pais, { clase: 'crea', ...pide }, fecha);
  const muestra = (r: ResultadoLey): ReturnType<typeof cuentasDeEmpresa> =>
    cuentasDeEmpresa(
      estado,
      {
        id: '',
        rama: pide.rama,
        region: pide.region,
        nombre: '',
        forma: -1,
        parte: parteDe(estado, pais, pide.rama, quiere * K.rinde[r]),
        tam: 1,
        margen: margenDe(estado, pais, pide.rama, r, fecha),
        racha: 0,
        solidez: 55,
        estado: 1,
      },
      cuentasDe(estado, pais),
    );
  const deCada = (f: (c: ReturnType<typeof muestra>) => number): Record<ResultadoLey, number> =>
    Object.fromEntries(RESULTADOS.map((r) => [r, f(muestra(r))])) as Record<ResultadoLey, number>;
  const total = cuesta * quiere * economia.nivelPrecios;
  const { territorio } = estado;
  return {
    no: impideCrear(estado, pide),
    seVota: estado.camara?.vota === true && pide.tamano === 'grande',
    anual: total / anios,
    total,
    anios,
    nota,
    factores,
    sale: saleDe(nota),
    produce: deCada((c) => c.produce * economia.nivelPrecios),
    gana: deCada((c) => c.gana * economia.nivelPrecios),
    empleos: deCada((c) => c.empleos),
    popularidad: signo(
      K.popularidad *
        (territorio?.regiones[pide.region]
          ? gustoDelPlan({ territorio }, pide.region, pide.tamano)
          : 0.3),
      3,
    ),
  };
}
/** Lo que ganaría de lo que vende una empresa del Estado que sale así, pasados los primeros años. */
const margenDe = (
  estado: ConEmpresas,
  pais: string,
  rama: Rama,
  sale: ResultadoLey,
  fecha: string,
): number =>
  deSector(rama).margen +
  config.gana.encaje * (encajeDe(pais, estado, rama).nota - 0.55) -
  config.gana.gestion * (1 - gestionDelEstado(estado, fecha)) +
  K.margen[sale];
function empezarACrear(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  { rama, region, tamano }: { rama: Rama; region: string; tamano: TamanoPlan },
  fecha: string,
): Acontecimiento | null {
  const p = preverCrear(partida, pais, { rama, region, tamano }, fecha);
  if (!p || p.no) return null;
  const { empresas: x, economia } = estado;
  (x.obras ??= []).push({
    id: nuevoId(estado),
    rama,
    region,
    tamano,
    desde: fecha,
    hasta: sumarMeses(fecha, 12 * p.anios),
    anual: Math.round(p.anual / economia.nivelPrecios),
    nota: Math.round(1e3 * p.nota) / 1e3,
  });
  apuntarGastoEmpresas(pais, estado);
  return anotarDecision(partida, pais, 'empresaCreada', {
    fecha,
    popularidad: p.popularidad,
    coste: p.total,
    empresa: { rama, region, tamano },
  });
}
/** Abre la fábrica de una empresa de fuera (Fase 55); si ya tenía otra en el país, crece la que había. */
function abrirDeFuera(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  { id, rama, region, nota }: Creando,
  { de, nombre, forma, produce, trato }: NonNullable<Creando['deFuera']>,
  fecha: string,
): void {
  const { empresas: x } = estado;
  const e: Empresa = {
    id,
    rama,
    region,
    nombre,
    forma,
    parte: Math.round(1e6 * parteDe(estado, pais, rama, produce)) / 1e6,
    tam: 1,
    margen: Math.round(1e4 * (deSector(rama).margen + config.gana.encaje * (nota - 0.55))) / 1e4,
    racha: 0,
    solidez: 66,
    nueva: fecha,
    de,
    ...(trato ? { trato } : {}),
  };
  x.visto[rama] ??= valoresDeRamas(pais, estado)[sitioDeRama(rama)]! / 1e6;
  const { empleos } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  const ya = x.lista.find(
    (y) => y.de === de && y.nombre === nombre && y.forma === forma && y.rama === rama,
  );
  if (ya) {
    const total = ya.parte + e.parte;
    ya.margen = Math.round((1e4 * (ya.margen * ya.parte + e.margen * e.parte)) / total) / 1e4;
    ya.parte = Math.round(1e6 * total) / 1e6;
    if (trato) ya.trato = trato;
  } else x.lista.push(e);
  const hecho = anotarDecision(partida, pais, 'inversionAbre', {
    fecha,
    popularidad: Math.min(1.1, 0.25 + 0.7 * pesa(estado, ventasDe(estado, pais, e))),
    empresa: { ...deEmpresa(ya ?? e), empleos },
  });
  if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
}
/** Abre una empresa que se estaba creando. */
function abrir(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  fecha: string,
  azar: Azar,
): void {
  const { empresas: x, economia } = estado;
  const listas = (x.obras ?? []).filter((o) => o.hasta <= fecha);
  if (!listas.length) return;
  x.obras = x.obras!.filter((o) => o.hasta > fecha);
  if (!x.obras.length) delete x.obras;
  for (const o of listas) {
    if (o.deFuera) {
      abrirDeFuera(partida, pais, estado, o, o.deFuera, fecha);
      continue;
    }
    const prob = saleDe(o.nota);
    const dado = azar.siguiente();
    const sale: ResultadoLey =
      dado < prob.bien ? 'bien' : dado < prob.bien + prob.regular ? 'regular' : 'mal';
    const e: Empresa = {
      id: o.id,
      rama: o.rama,
      region: o.region,
      ...bautizar(pais, `${o.rama}-${o.id}`, x.lista),
      forma: x.lista.some((y) => y.rama === o.rama && y.forma === -1) ? -2 : -1,
      parte: 0,
      tam: 1,
      margen: 0,
      racha: 0,
      solidez: 60,
      estado: 1,
      ajuste: K.margen[sale],
      nueva: fecha,
    };
    e.parte =
      Math.round(
        1e6 *
          parteDe(
            estado,
            pais,
            o.rama,
            K.tamanos[o.tamano ?? 'mediano'].valor * economia.pib * K.rinde[sale],
          ),
      ) / 1e6;
    e.margen =
      Math.round(1e4 * (margenDe(estado, pais, o.rama, sale, fecha) - config.gana.nueva)) / 1e4;
    x.lista.push(e);
    x.visto[o.rama] ??= valoresDeRamas(pais, estado)[sitioDeRama(o.rama)]! / 1e6;
    const { empleos } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
    const hecho = anotarDecision(partida, pais, 'empresaAbre', {
      fecha,
      popularidad: sale === 'bien' ? 0.8 : sale === 'regular' ? 0.4 : 0.1,
      empresa: { ...deEmpresa(e), sale, empleos, tamano: o.tamano },
    });
    if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
  }
}

// ── La votación ──

/** ¿Hay que votarlo? */
export function hayQueVotar(partida: Partida, pais: string, pide: PideEmpresa): boolean {
  const p =
    pide.hace === 'parte' ? preverParte(partida, pais, pide) : preverCrear(partida, pais, pide);
  return p?.seVota === true;
}
/** Lo que impide pedirlo; null si se puede. */
export function impideEmpresa(
  partida: Pick<Partida, 'paises' | 'fecha'>,
  pais: string,
  pide: PideEmpresa,
  fecha = partida.fecha,
): ImpideParte | ImpideCrear | null {
  const p =
    pide.hace === 'parte'
      ? preverParte(partida, pais, pide, fecha)
      : preverCrear(partida, pais, pide, fecha);
  return p ? p.no : 'noVale';
}
/** Lo que se prevé que voten los diputados. Null si no hay Parlamento. */
export function preverVotoEmpresas(
  estado: EstadoPais,
  pide: PideEmpresa,
  { campana = 0 }: { campana?: number } = {},
): PrevisionVoto | null {
  if (!conEmpresas(estado) || !conDatos(estado) || !estado.gabinete) return null;
  const { pais } = estado.gabinete;
  const solo = { paises: { [pais]: estado }, fecha: '' } as Pick<Partida, 'paises' | 'fecha'>;
  const p = pide.hace === 'parte' ? preverParte(solo, pais, pide) : preverCrear(solo, pais, pide);
  if (!p) return null;
  const ingresos = Math.max(1, totalIngresos(estado.presupuesto));
  const deficit = Math.max(0, totalGastos(estado.presupuesto) / ingresos - 1);
  const alAnio = 'anual' in p ? p.anual : (12 * p.coste) / Math.max(12, p.meses);
  const quita = pide.hace === 'parte' && 'prima' in p ? 0.05 * p.prima : 0;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: W.base + W.porPopularidad * p.popularidad - quita },
      {
        factor: 'coste',
        valor: entre((-W.porCoste * alAnio * (1 + W.porDeficit * deficit)) / ingresos, -0.3, 0.1),
      },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
    ],
    p.popularidad,
  );
}
const hacer = (
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  pide: PideEmpresa,
  fecha: string,
): Acontecimiento | null =>
  pide.hace === 'parte'
    ? cambiarParte(partida, pais, estado, pide, fecha)
    : empezarACrear(partida, pais, estado, pide, fecha);
/** Se vota (o se aprueba por decreto, donde no se vota) y queda anotado en el historial. */
export function votarEmpresas(
  partida: Partida,
  pais: string,
  pide: PideEmpresa,
  azar: Azar,
  { fecha = partida.fecha, campana = 0 }: { fecha?: string; campana?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado) || !conDatos(estado) || impideEmpresa(partida, pais, pide, fecha))
    return null;
  const { camara } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota ? preverVotoEmpresas(estado, pide, { campana }) : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const votacion = {
    escanos: camara?.escanos ?? 0,
    ...votos,
    ...(seVota ? {} : { decreto: true as const }),
    cambios: [],
    dinero: 0,
    ley: 'empresas' as const,
  };
  if (votos.aprobada) {
    const hecho = hacer(partida, pais, estado, pide, fecha);
    if (hecho) hecho.votacion = votacion;
    return hecho;
  }
  const e = pide.hace === 'parte' ? suya(estado, pide.id) : undefined;
  return anotarDecision(partida, pais, 'empresaRechazada', {
    fecha,
    popularidad: prevision?.siSePierde ?? 0,
    votacion,
    empresa:
      pide.hace === 'parte' && e
        ? { ...deEmpresa(e), partes: [e.estado ?? 0, pide.parte], paga: pide.paga }
        : pide.hace === 'crea'
          ? { rama: pide.rama, region: pide.region, tamano: pide.tamano }
          : undefined,
  });
}

// ── Una empresa en crisis ──

export interface PrevisionSalida {
  salida: SalidaCrisis;
  no: 'buscado' | 'manda' | null;
  /** Lo que cuesta (dólares corrientes). */
  coste: number;
  /** La probabilidad de que se salve (0 a 1). */
  sale: number;
  /** Los empleos que se conservan si sale, o los que se pierden. */
  empleos: number;
  /** Los puntos de popularidad, si sale y si no. */
  popularidad: number;
  parte?: number;
  cuota?: number;
}
export function preverSalidas(
  partida: Partida,
  pais: string,
  id = partida.paises[pais]?.empresas?.crisis?.id,
  fecha = partida.fecha,
): PrevisionSalida[] {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado) || !id) return [];
  const e = suya(estado, id);
  if (!e) return [];
  const { economia, presupuesto, empresas: x } = estado;
  const { ventas, empleos } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  const mira = mirarEmpresas(partida, pais, estado, fecha);
  const manda = mandaEnElla(e);
  const deEmpleo = (100 * empleos) / Math.max(1, presupuesto.activos * (1 - economia.paro));
  const viene =
    0.55 * (encajeDe(pais, estado, e.rama).nota - 0.5) +
    1.1 * entre(mira.crece(e.rama), -0.15, 0.1) -
    0.8 * entre(mira.coste(e.rama), -0.1, 0.2);
  const necesita = C.necesita * ventas * economia.nivelPrecios;
  return SALIDAS.map((salida): PrevisionSalida => {
    if (salida === 'caer') {
      return {
        salida,
        no: null,
        coste: 0,
        sale: 0,
        empleos: -empleos,
        popularidad: signo(C.caer.popularidad * deEmpleo + C.caer.gusta, 6),
      };
    }
    const o = C[salida];
    const gestion = salida === 'entrar' || manda ? 0.25 * (mira.gestion - 0.5) : 0;
    return {
      salida,
      no:
        salida === 'entrar' && manda
          ? 'manda'
          : salida === 'comprador' && x.crisis?.buscado
            ? 'buscado'
            : null,
      coste: salida === 'comprador' ? 0 : necesita,
      sale: entre(o.sale + viene + gestion, 0.05, 0.93),
      empleos: Math.round(empleos * (salida === 'comprador' ? 1 + C.comprador.plantilla : 1)),
      popularidad: signo(o.popularidad + 1.6 * deEmpleo, 3),
      ...(salida === 'entrar' ? { parte: C.entrar.parte } : {}),
      ...(salida === 'prestar' && !manda
        ? { cuota: (necesita * (1 + C.prestar.interes * C.prestar.anios)) / C.prestar.anios }
        : {}),
    };
  });
}
function salir(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  e: Empresa,
  salida: SalidaCrisis,
  fecha: string,
  azar: Azar,
): Acontecimiento | null {
  const { empresas: x, economia } = estado;
  const p = preverSalidas(partida, pais, e.id, fecha).find((o) => o.salida === salida);
  if (!p || p.no) return null;
  const antes = e.estado ?? 0;
  const contar = (tipo: TipoDecision, popularidad: number, mas: Partial<HechoEmpresa> = {}) => {
    apuntarGastoEmpresas(pais, estado);
    return anotarDecision(partida, pais, tipo, {
      fecha,
      popularidad,
      ...(p.coste ? { coste: p.coste } : {}),
      empresa: { ...deEmpresa(e), salida, empleos: Math.abs(p.empleos), ...mas },
    });
  };
  if (salida === 'caer') {
    cerrar(estado, e);
    acabarCrisis(estado, e, fecha);
    cambiarConfianza(economia, -0.8 * Math.min(2, pesa(estado, ventasDe(estado, pais, e))));
    return contar('empresaCierra', p.popularidad);
  }
  const seSalva = azar.probabilidad(p.sale);
  const o = C[salida];
  if (salida === 'comprador') {
    if (!seSalva) {
      if (x.crisis?.id === e.id) x.crisis.buscado = true;
      return contar('empresaSinComprador', 0);
    }
    delete e.estado;
    delete e.orden;
    delete e.ordenada;
    e.meta = C.comprador.plantilla;
  } else {
    estado.tesoreria -= p.coste;
    if (salida === 'entrar') {
      e.estado = Math.max(antes, C.entrar.parte);
      delete e.meta;
    } else if (p.cuota) {
      e.debe = {
        cuota: Math.round(p.cuota / economia.nivelPrecios),
        quedan: 12 * C.prestar.anios,
      };
    }
    // (Cada rescate de una privada anima a las demás a arriesgar más.)
    if (antes < config.decide) (x.rescates ??= []).push(fecha);
  }
  e.cambio = fecha;
  // Si no sale, aguanta unos meses con el dinero nuevo y vuelve a caer.
  e.solidez = seSalva ? o.solidez : 34;
  e.ajuste = Math.round(1e4 * ((e.ajuste ?? 0) + (seSalva ? o.margen : C.noSale))) / 1e4;
  e.margen = Math.round(1e4 * (seSalva ? Math.max(e.margen + 0.04, 0.01) : e.margen)) / 1e4;
  if (seSalva) e.racha = Math.max(0, e.racha);
  acabarCrisis(estado, e, fecha);
  return contar(
    salida === 'comprador' ? 'empresaConComprador' : 'empresaRescatada',
    p.popularidad,
    {
      partes: [antes, e.estado ?? 0],
    },
  );
}
const ventasDe = (estado: ConEmpresas, pais: string, e: Empresa): number =>
  cuentasDeEmpresa(estado, e, cuentasDe(estado, pais)).ventas;
function acabarCrisis({ empresas: x }: ConEmpresas, e: Empresa, fecha: string): void {
  if (x.crisis?.id !== e.id) return;
  delete x.crisis;
  x.ultima = fecha;
}

/** Decide sobre las empresas. Null si no se puede. (Lo que se vota pasa antes por registrarEmpresas.) */
export function decidirEmpresas(
  partida: Partida,
  pais: string,
  accion: AccionEmpresas,
  azar: Azar,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado)) return null;
  if ('pide' in accion) return hacer(partida, pais, estado, accion.pide, fecha);
  if ('orden' in accion) return ordenar(partida, pais, estado, accion.orden, fecha);
  const e = estado.empresas.crisis && suya(estado, estado.empresas.crisis.id);
  return e ? salir(partida, pais, estado, e, accion.crisis, fecha, azar) : null;
}

// ── Los demás países ──

/** Lo que hace otro país con una empresa que se queda sin dinero. */
function crisisComoIa(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  e: Empresa,
  fecha: string,
  azar: Azar,
): void {
  const { presupuesto, economia } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const estatista = pesoDelEstado(pais, estado);
  const ayuda =
    (I.rescata + 0.5 * estatista) * (saldo < I.saldo || estado.mercado?.quiebra ? 0.3 : 1);
  const salida: SalidaCrisis = azar.probabilidad(ayuda)
    ? !mandaEnElla(e) && azar.probabilidad(0.25 + estatista)
      ? 'entrar'
      : 'prestar'
    : azar.probabilidad(0.6)
      ? 'comprador'
      : 'caer';
  const hecho = salir(partida, pais, estado, e, salida, fecha, azar);
  if (hecho?.tipo === 'empresaSinComprador') salir(partida, pais, estado, e, 'caer', fecha, azar);
}
function comoIa(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  fecha: string,
  azar: Azar,
): void {
  const { presupuesto, economia, empresas: x } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const apurado = saldo < I.saldo || !!estado.mercado?.quiebra;
  const estatista = pesoDelEstado(pais, estado);
  const parte = (e: Empresa, n: number, paga = true): void => {
    cambiarParte(partida, pais, estado, { id: e.id, parte: n, paga }, fecha);
  };
  const suyas = x.lista.filter((e) => e.estado);
  const ajenas = x.lista.filter((e) => !mandaEnElla(e));
  if (suyas.length && azar.probabilidad((apurado ? I.vendeApurado : I.vende) * (1.1 - estatista))) {
    const e = azar.elegir(suyas);
    parte(e, azar.probabilidad(0.6) ? 0 : (PARTES.filter((n) => n < e.estado!).at(-1) ?? 0));
  } else if (ajenas.length && azar.probabilidad(I.compra + I.porEstado * estatista ** 2)) {
    // (Con poco dinero o costumbre de mandar en las empresas, a veces se quita sin pagar.)
    const quita = estatista > 0.3 && azar.probabilidad(apurado ? 2 * I.quita : I.quita);
    if (quita || !apurado) parte(azar.elegir(ajenas), azar.probabilidad(0.5) ? 1 : 0.51, !quita);
  }
  const mandan = x.lista.filter(mandaEnElla);
  if (mandan.length && azar.probabilidad(I.manda)) {
    const orden = apurado
      ? 'ganar'
      : economia.paro > 0.12
        ? 'empleo'
        : azar.elegir([...ORDENES_EMPRESA, null]);
    ordenar(partida, pais, estado, { id: azar.elegir(mandan).id, orden }, fecha);
  }
  if (!apurado && azar.probabilidad(I.crea * (0.4 + 3 * estatista))) {
    const rama = azar.elegir(RAMAS_CON_EMPRESA);
    const region = mejorRegion(estado, 'crea', rama);
    const tamano = azar.probabilidad(0.7) ? 'pequeno' : 'mediano';
    empezarACrear(partida, pais, estado, { rama, region, tamano }, fecha);
  }
}

// ── El mes ──

/** Una empresa privada nueva se hace grande donde hay menos de las que caben. */
function nacer(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  fecha: string,
  azar: Azar,
): void {
  const { empresas: x } = estado;
  const caben = cuantasCaben(estado);
  if (x.lista.length >= caben || !azar.probabilidad(config.nace.alAnio)) return;
  const valores = valoresDeRamas(pais, estado);
  const pesos = RAMAS_CON_EMPRESA.map((rama) =>
    x.lista.some((e) => e.rama === rama)
      ? 0
      : valores[sitioDeRama(rama)]! *
        deSector(rama).grande *
        encajeDe(pais, estado, rama).nota ** 3,
  );
  let resto = azar.siguiente() * suma(pesos);
  const rama = RAMAS_CON_EMPRESA.find((_, i) => (resto -= pesos[i]!) <= 0 && pesos[i]! > 0);
  if (!rama) return;
  const id = nuevoId(estado);
  const margen = deSector(rama).margen;
  const e: Empresa = {
    id,
    rama,
    region: dondeEsta(estado, rama)[0]?.[0] ?? zonasDe(estado)[0] ?? '',
    ...bautizar(pais, `${rama}-${id}`, x.lista),
    parte: Math.round(1e4 * deSector(rama).grande * config.nace.parte) / 1e4,
    tam: 1,
    margen,
    racha: 0,
    solidez: 70,
  };
  x.lista.push(e);
  x.visto[rama] ??= Math.round(valores[sitioDeRama(rama)]! / 1e4) / 100;
  if (pais !== partida.jugador.paisId) return;
  const { empleos } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  avisar(
    partida,
    anotarDecision(partida, pais, 'empresaNace', {
      fecha,
      popularidad: 0.2,
      empresa: { ...deEmpresa(e), empleos },
    }),
    false,
  );
}
/** La crisis del país del jugador: empieza una, o se acaba el plazo de la que hay. */
function crisisDelJugador(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  peor: Empresa | undefined,
  fecha: string,
  azar: Azar,
): void {
  const { empresas: x } = estado;
  if (x.crisis) {
    const e = suya(estado, x.crisis.id);
    if (!e) delete x.crisis;
    else if (x.crisis.hasta <= fecha) {
      const hecho = salir(partida, pais, estado, e, 'caer', fecha, azar);
      if (hecho) avisar(partida, hecho, true);
    }
    return;
  }
  if (!peor || (x.ultima && fecha < sumarMeses(x.ultima, C.descanso))) return;
  x.crisis = {
    id: peor.id,
    desde: fecha,
    hasta: sumarMeses(fecha, Math.round(C.dias / 30)),
  };
  const { empleos, gana } = cuentasDeEmpresa(estado, peor, cuentasDe(estado, pais));
  const hecho = anotarDecision(partida, pais, 'empresaEnCrisis', {
    fecha,
    popularidad: -0.4,
    empresa: {
      ...deEmpresa(peor),
      empleos,
      gana: Math.round(gana * estado.economia.nivelPrecios),
      partes: [peor.estado ?? 0, peor.estado ?? 0],
    },
  });
  avisar(partida, hecho, true);
}
/** Lo que pasa cada mes con las grandes empresas de todos los países. */
export const sistemaEmpresas: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    const mes = fecha.slice(5, 7);
    const trimestre = ['01', '04', '07', '10'].includes(mes);
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conEmpresas(estado)) continue;
      const propio = id === partida.jugador.paisId;
      abrir(partida, id, estado, fecha, azar);
      const malas = trimestre ? trimestreDeEmpresas(partida, id, estado, fecha, azar) : [];
      if (propio) crisisDelJugador(partida, id, estado, malas[0], fecha, azar);
      else {
        for (const e of malas) crisisComoIa(partida, id, estado, e, fecha, azar);
        if (mes === '02') comoIa(partida, id, estado, fecha, azar);
      }
      if (mes === '06') nacer(partida, id, estado, fecha, azar);
      mesDeEmpresas(id, estado);
    }
  }
};
