/**
 * Lo que se decide sobre internet (Fase 48): de quién es la red y qué se pide a las empresas, las frecuencias de cada
 * red móvil nueva, las redes que pone el Estado por regiones, el control de internet, la ciberseguridad y los centros
 * de datos. Con lo que se prevé, los ciberataques, lo que hacen los demás países y el sistema que lo mueve cada mes.
 * Las cuentas están en src/sim/telecom.ts. Motor puro, sin interfaz.
 */
import { avisar, cambiarPopularidad, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/telecom.json';
import { anotarDecision, tutelado } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { zonasDe } from './infraestructuras';
import { grupoDe } from './ministros';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos, type Ministerio } from './presupuesto';
import {
  amenazaDe,
  apuntarGasto,
  conTelecom,
  costeDeUno,
  cuantosHay,
  gastoDeTelecom,
  hastaDonde,
  media,
  mesDeTelecom,
  MODOS_SUBASTA,
  mundoTelecom,
  NIVELES_CONTROL,
  notaDeRegion,
  partesDe,
  redQueEspera,
  type Ciberataque,
  type ConTelecom,
  type Despliegue,
  type DuenoRed,
  type Generacion,
  type ModoSubasta,
  type NivelControl,
  type NivelTelecom,
  type ObjetivoAtaque,
  type RedInternet,
  type Telecom,
} from './telecom';

const D = config.despliegues;
const A = config.ataque;
const I = config.ia;
const L = config.control;

export const METAS_DESPLIEGUE: readonly number[] = D.metas;
export const DESPLIEGUES_A_LA_VEZ = D.maximo;

/** Las normas que se pueden cambiar; lo que no se dice, sigue igual. */
export interface CambioTelecom {
  dueno?: DuenoRed;
  ayuda?: NivelTelecom;
  obliga?: NivelTelecom;
  control?: NivelControl;
  ciber?: NivelTelecom;
  ayudaCentros?: NivelTelecom;
}
export type AccionTelecom =
  | { cambio: CambioTelecom }
  | { subasta: ModoSubasta }
  | { despliega: { region: string; que: RedInternet; meta: number } }
  | { cancela: string }
  | { ataque: 'pagar' | 'recuperar' };

/** Lo que se cuenta de una decisión sobre internet, o de lo que pasa con él. */
export interface HechoTelecom {
  dueno?: [antes: DuenoRed, ahora: DuenoRed];
  ayuda?: [antes: NivelTelecom, ahora: NivelTelecom];
  obliga?: [antes: NivelTelecom, ahora: NivelTelecom];
  control?: [antes: NivelControl, ahora: NivelControl];
  ciber?: [antes: NivelTelecom, ahora: NivelTelecom];
  ayudaCentros?: [antes: NivelTelecom, ahora: NivelTelecom];
  /** La red móvil nueva: cómo se han dado las frecuencias y lo que se ha ingresado. */
  red?: Generacion;
  modo?: ModoSubasta;
  ingreso?: number;
  /** Una red del Estado en una región: hasta qué cobertura, los meses y si se deja a medias. */
  region?: string;
  que?: RedInternet;
  meta?: number;
  meses?: number;
  deja?: true;
  /** Un ciberataque: a quién, el rescate que piden y lo que se hace. */
  objetivo?: ObjetivoAtaque;
  rescate?: number;
  responde?: 'pagar' | 'recuperar';
  /** Se pagó y no devolvieron los datos. */
  falla?: true;
}

type EstadoT = EstadoPais & ConTelecom;
const completo = (estado: EstadoPais | undefined): estado is EstadoT => conTelecom(estado);
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
const hayElecciones = ({ gabinete }: Pick<EstadoPais, 'gabinete'>): boolean =>
  !gabinete || !grupoDe(gabinete);

// ── Las normas ──

const NIVELES = {
  ayuda: config.ayudas.paga.length,
  obliga: config.obliga.precio.length,
  ciber: config.ciber.gasto.length,
  ayudaCentros: config.centros.paga.length,
} as const;
type ConNiveles = keyof typeof NIVELES;
const CON_NIVELES = Object.keys(NIVELES) as ConNiveles[];

/** Los meses que faltan para poder cambiar otra vez de dueño. */
export function esperaDelDueno({ cambiado }: Pick<Telecom, 'cambiado'>, fecha: string): number {
  if (!cambiado) return 0;
  const hasta = sumarMeses(cambiado, config.cambioDueno.espera);
  let meses = 0;
  while (meses < config.cambioDueno.espera && sumarMeses(fecha, meses) < hasta) meses++;
  return meses;
}
/** Lo que de verdad cambia, o null si nada. */
export function cambioDeTelecom(
  { telecom: t }: Pick<ConTelecom, 'telecom'>,
  cambio: CambioTelecom,
  fecha: string,
): CambioTelecom | null {
  const valido: CambioTelecom = {};
  if (
    cambio.dueno &&
    cambio.dueno in config.duenos &&
    cambio.dueno !== t.dueno &&
    esperaDelDueno(t, fecha) === 0
  ) {
    valido.dueno = cambio.dueno;
  }
  for (const k of CON_NIVELES) {
    const n = cambio[k];
    if (n === undefined || !Number.isInteger(n) || n < 0 || n >= NIVELES[k]) continue;
    if (n !== (t[k] ?? 0)) valido[k] = n;
  }
  // (Si la red es del Estado, no hay empresas a las que ayudar ni obligar.)
  if ((valido.dueno ?? t.dueno) === 'publica') {
    delete valido.ayuda;
    delete valido.obliga;
  }
  if (cambio.control && NIVELES_CONTROL.includes(cambio.control) && cambio.control !== t.control) {
    valido.control = cambio.control;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}

export interface CondicionesTelecom {
  /** Lo que se paga ahora (dólares de hoy; negativo, lo que se ingresa) y lo que cambia el gasto al año. */
  coste: number;
  alAnio: number;
  popularidad: number;
  confianza: number;
}
/** Pone un cambio, sin pagarlo ni anotarlo. */
function ponerCambio(t: Telecom, cambio: CambioTelecom, fecha: string): void {
  if (cambio.dueno) {
    t.dueno = cambio.dueno;
    t.cambiado = fecha;
    if (cambio.dueno === 'publica') {
      delete t.ayuda;
      delete t.obliga;
    }
  }
  for (const k of ['ayuda', 'obliga', 'ayudaCentros'] as const) {
    if (cambio[k]) t[k] = cambio[k];
    else if (cambio[k] === 0) delete t[k];
  }
  if (cambio.ciber !== undefined) t.ciber = cambio.ciber;
  if (cambio.control) t.control = cambio.control;
}
const gastoAlAnio = (estado: Pick<ConTelecom, 'telecom' | 'economia'>): number =>
  Object.values(gastoDeTelecom(estado)).reduce((n, x) => n + x, 0);
/** Lo que gusta (o la confianza que da) llegar a un nivel de control desde otro. */
function porElControl(
  antes: NivelControl,
  ahora: NivelControl,
  que: 'popularidad' | 'confianza',
): number {
  const desde = NIVELES_CONTROL.indexOf(antes);
  const hasta = NIVELES_CONTROL.indexOf(ahora);
  const pasos = NIVELES_CONTROL.slice(Math.min(desde, hasta) + 1, Math.max(desde, hasta) + 1);
  const total = pasos.reduce((n, x) => n + L.niveles[x][que], 0);
  return hasta > desde ? total : -total * L.vuelve;
}
export function condicionesDeTelecom(
  estado: ConTelecom & Pick<EstadoPais, 'gabinete'>,
  cambio: CambioTelecom,
  fecha: string,
): CondicionesTelecom {
  const { telecom: t, economia } = estado;
  let coste = 0;
  let popularidad = 0;
  let confianza = 0;
  if (cambio.dueno) {
    const [paga, gusta, fe] = (
      config.cambioDueno[cambio.dueno] as Partial<Record<DuenoRed, number[]>>
    )[t.dueno] as [number, number, number];
    coste += paga * config.cambioDueno.valor * pibNominal(economia);
    popularidad += gusta;
    confianza += fe;
  }
  const pasa = (k: ConNiveles): number => (cambio[k] === undefined ? 0 : cambio[k] - (t[k] ?? 0));
  popularidad += config.ayudas.popularidad * pasa('ayuda');
  popularidad += config.ciber.popularidad * pasa('ciber');
  popularidad += config.centros.popularidad * pasa('ayudaCentros');
  if (cambio.obliga !== undefined) {
    const antes = t.obliga ?? 0;
    popularidad += config.obliga.popularidad[cambio.obliga]! - config.obliga.popularidad[antes]!;
    confianza += config.obliga.confianza[cambio.obliga]! - config.obliga.confianza[antes]!;
  }
  if (cambio.control) {
    const veces = hayElecciones(estado) ? 1 : L.cerrado;
    popularidad += veces * porElControl(t.control, cambio.control, 'popularidad');
    confianza += porElControl(t.control, cambio.control, 'confianza');
  }
  const con = { telecom: { ...t }, economia };
  ponerCambio(con.telecom, cambio, fecha);
  return {
    coste: Math.round(coste),
    alAnio: Math.round(gastoAlAnio(con) - gastoAlAnio(estado)),
    popularidad: decimas(popularidad),
    confianza: decimas(confianza),
  };
}
function cambiarConfianza({ economia }: Pick<ConTelecom, 'economia'>, puntos: number): void {
  if (!puntos) return;
  economia.confianzaEmpresas = Math.min(100, Math.max(10, economia.confianzaEmpresas + puntos));
}
function cambiarNormas(
  partida: Partida,
  pais: string,
  estado: EstadoT,
  pedido: CambioTelecom,
  fecha: string,
): Acontecimiento | null {
  const cambio = cambioDeTelecom(estado, pedido, fecha);
  if (!cambio) return null;
  const c = condicionesDeTelecom(estado, cambio, fecha);
  const { telecom: t } = estado;
  const antes = { ...t };
  ponerCambio(t, cambio, fecha);
  estado.tesoreria -= c.coste;
  cambiarConfianza(estado, c.confianza);
  apuntarGasto(estado);
  const hecho: HechoTelecom = {};
  if (cambio.dueno) hecho.dueno = [antes.dueno, t.dueno];
  if (cambio.control) hecho.control = [antes.control, t.control];
  for (const k of CON_NIVELES) if (cambio[k] !== undefined) hecho[k] = [antes[k] ?? 0, t[k] ?? 0];
  return anotarDecision(partida, pais, 'telecom', {
    fecha,
    coste: c.coste,
    popularidad: c.popularidad,
    ...(cambio.control || cambio.dueno ? { intensidad: 3 } : {}),
    telecom: hecho,
  });
}

// ── La red móvil nueva ──

/** Lo que se ingresa por las frecuencias de la red que espera (dólares de hoy). */
export function ingresoDeSubasta(
  { telecom: t, economia }: Pick<ConTelecom, 'telecom' | 'economia'>,
  modo: ModoSubasta,
): number {
  if (t.dueno === 'publica') return 0;
  const S = config.subasta;
  return Math.round(
    S.vale * pibNominal(economia) * S[modo].ingreso * (t.dueno === 'privada' ? S.privada : 1),
  );
}
function lanzarRed(
  partida: Partida,
  pais: string,
  estado: EstadoT,
  modo: ModoSubasta,
  fecha: string,
): Acontecimiento | null {
  const { telecom: t } = estado;
  const red = redQueEspera(t, fecha);
  if (!red || !MODOS_SUBASTA.includes(modo)) return null;
  const ingreso = ingresoDeSubasta(estado, modo);
  t.antes = t.movil.map((n, k) => Math.max(n, t.antes?.[k] ?? 0));
  t.movil = t.movil.map(() => 0);
  t.gen = red;
  t.subasta = modo;
  // (Las antenas que estaba poniendo el Estado pasan a la red nueva.)
  for (const d of t.despliegues ?? []) {
    if (d.que === 'movil') Object.assign(d, { desde: 0, meses: d.quedan });
  }
  estado.tesoreria += ingreso;
  return anotarDecision(partida, pais, 'redMovil', {
    fecha,
    coste: -ingreso,
    popularidad: config.subasta[modo].popularidad,
    telecom: { red, modo, ingreso },
  });
}

// ── Las redes del Estado ──

export interface CondicionesDespliegue {
  coste: number;
  meses: number;
  /** Los hogares (fibra) o las personas (antenas) a los que llega. */
  llega: number;
  /** Los que tendrían las empresas sin hacer nada (tanto por uno). */
  solas: number;
  /** La conexión de la región hoy y con la red puesta (0 a 100). */
  conexion: [hoy: number, tras: number];
  popularidad: number;
}
/** Por qué no se puede poner una red en una región. */
export type ImpideDespliegue = 'yaEsta' | 'enMarcha' | 'muchas';
export function impideDespliegue(
  estado: ConTelecom,
  region: string,
  que: RedInternet,
  meta: number,
): ImpideDespliegue | null {
  const { telecom: t } = estado;
  const k = zonasDe(estado).indexOf(region);
  if (k < 0 || !D.metas.includes(meta) || t[que][k]! > meta - D.minimo) return 'yaEsta';
  if (t.despliegues?.some((d) => d.region === region && d.que === que)) return 'enMarcha';
  return (t.despliegues?.length ?? 0) >= D.maximo ? 'muchas' : null;
}
/** Lo que cuesta, lo que tarda y a cuántos llega. */
export function condicionesDeDespliegue(
  estado: ConTelecom,
  region: string,
  que: RedInternet,
  meta: number,
  fecha: string,
): CondicionesDespliegue {
  const { telecom: t, economia } = estado;
  const k = Math.max(0, zonasDe(estado).indexOf(region));
  const hoy = t[que][k]!;
  const faltan = Math.max(0, meta - hoy);
  const parte = partesDe(estado)[k]!;
  const llega = faltan * cuantosHay(estado, que, parte);
  const [base, mas] = D.meses as [number, number];
  const [gusta, porGente] = D.popularidad as [number, number];
  // (Los últimos hogares son los más caros.)
  const ultimos = 1 + (D.ultimos - 1) * meta ** 6;
  const con = { ...t, [que]: t[que].map((n, i) => (i === k ? Math.max(n, meta) : n)) };
  return {
    coste: Math.round(llega * costeDeUno(estado, que, k, fecha) * ultimos * economia.nivelPrecios),
    meses: Math.round(base + mas * faltan),
    llega: Math.round(llega),
    solas: Math.max(hoy, hastaDonde(estado, que)[k]!),
    conexion: [notaDeRegion(t, k), notaDeRegion(con, k)],
    popularidad: decimas(gusta + porGente * parte * faltan),
  };
}
function desplegar(
  partida: Partida,
  pais: string,
  estado: EstadoT,
  { region, que, meta }: { region: string; que: RedInternet; meta: number },
  fecha: string,
): Acontecimiento | null {
  if (que !== 'fibra' && que !== 'movil') return null;
  if (impideDespliegue(estado, region, que, meta)) return null;
  const { telecom: t } = estado;
  const c = condicionesDeDespliegue(estado, region, que, meta, fecha);
  t.contador = (t.contador ?? 0) + 1;
  const nuevo: Despliegue = {
    id: `r${t.contador}`,
    region,
    que,
    desde: t[que][zonasDe(estado).indexOf(region)]!,
    meta,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
    fecha,
  };
  t.despliegues = [...(t.despliegues ?? []), nuevo];
  apuntarGasto(estado);
  return anotarDecision(partida, pais, 'telecom', {
    fecha,
    // (Se paga mientras se hace.)
    popularidad: decimas(c.popularidad / 3),
    telecom: { region, que, meta, meses: c.meses },
    ...(region ? { territorio: { region } } : {}),
  });
}
function cancelar(
  partida: Partida,
  pais: string,
  estado: EstadoT,
  id: string,
  fecha: string,
): Acontecimiento | null {
  const { telecom: t } = estado;
  const suyo = t.despliegues?.find((d) => d.id === id);
  if (!suyo) return null;
  t.despliegues = t.despliegues!.filter((d) => d !== suyo);
  if (t.despliegues.length === 0) delete t.despliegues;
  apuntarGasto(estado);
  return anotarDecision(partida, pais, 'telecom', {
    fecha,
    popularidad: -0.5,
    telecom: { region: suyo.region, que: suyo.que, meta: suyo.meta, deja: true },
    ...(suyo.region ? { territorio: { region: suyo.region } } : {}),
  });
}

// ── Los ciberataques ──

/**
 * Lo que hace un ciberataque en un país (lo llama src/sim/acontecimientos.ts). Desde cierta fuerza deja un servicio
 * bloqueado: el país del jugador puede pagar el rescate o recuperar los datos; los demás los recuperan.
 */
export function trasElCiberataque(
  estado: ConTelecom,
  intensidad: number,
  lugar: number,
  fecha: string,
  decide: boolean,
): HechoTelecom {
  const suyos = Object.entries(A.objetivos) as [ObjetivoAtaque, { peso: number }][];
  // (Con un ataque sin resolver, no hay otro a la vez que decidir.)
  let resto = ((lugar * 7919) % 1) * suyos.reduce((n, [, o]) => n + o.peso, 0);
  const objetivo = suyos.find(([, o]) => (resto -= o.peso) < 0)?.[0] ?? 'hospitales';
  if (intensidad < A.desde || estado.telecom.ataque) return { objetivo };
  const pib = pibNominal(estado.economia);
  const [min, max] = A.meses as [number, number];
  const ataque: Ciberataque = {
    objetivo,
    fecha,
    hasta: sumarDias(fecha, A.dias),
    rescate: Math.round(A.rescate * pib * intensidad),
    recuperar: Math.round(A.recuperar * pib * intensidad),
    meses: Math.round(min + ((max - min) * (intensidad - A.desde)) / (5 - A.desde)),
  };
  if (decide) estado.telecom.ataque = ataque;
  else recuperar(estado, ataque, fecha);
  return { objetivo, ...(decide ? { rescate: ataque.rescate, meses: ataque.meses } : {}) };
}
/** Lo que se pierde mientras se recuperan los datos. */
export const loQuePierde = (
  { presupuesto }: Pick<ConTelecom, 'presupuesto'>,
  { objetivo, recuperar: coste }: Pick<Ciberataque, 'objetivo' | 'recuperar'>,
): { coste: number; servicio: number; ministerio: Ministerio } => {
  const o = A.objetivos[objetivo] as {
    ministerio: Ministerio;
    servicio: number;
    ingresos?: number;
  };
  return {
    coste: Math.round(coste + (o.ingresos ?? 0) * totalIngresos(presupuesto)),
    servicio: o.servicio,
    ministerio: o.ministerio,
  };
};
function recuperar(estado: ConTelecom & { tesoreria?: number }, a: Ciberataque, fecha: string) {
  const pierde = loQuePierde(estado, a);
  estado.tesoreria = (estado.tesoreria ?? 0) - pierde.coste;
  estado.telecom.caido = {
    ministerio: pierde.ministerio,
    puntos: pierde.servicio,
    hasta: sumarMeses(fecha, a.meses),
  };
  return pierde;
}
function responder(
  partida: Partida,
  pais: string,
  estado: EstadoT,
  responde: 'pagar' | 'recuperar',
  fecha: string,
): Acontecimiento | null {
  const { telecom: t } = estado;
  const { ataque: a } = t;
  if (!a || (responde !== 'pagar' && responde !== 'recuperar')) return null;
  delete t.ataque;
  const [alPagar, alRecuperar] = A.popularidad as [number, number];
  let coste = 0;
  // (Que devuelvan los datos no depende de lo que se haga después: está escrito en el ataque.)
  const falla = responde === 'pagar' && (a.rescate % 1000) / 1000 < A.fallan;
  if (responde === 'pagar') {
    coste += a.rescate;
    estado.tesoreria -= a.rescate;
    t.pago = sumarMeses(fecha, A.repiten[1]!);
    t.amenaza = amenazaDe(estado, fecha);
  }
  if (responde === 'recuperar' || falla) coste += recuperar(estado, a, fecha).coste;
  return anotarDecision(partida, pais, 'rescateDatos', {
    fecha,
    coste,
    popularidad: decimas(responde === 'recuperar' ? alRecuperar : falla ? 1.8 * alPagar : alPagar),
    telecom: {
      objetivo: a.objetivo,
      responde,
      ...(falla ? { falla: true } : {}),
      ...(responde === 'recuperar' || falla ? { meses: a.meses } : {}),
    },
  });
}

/** Decide sobre internet en un país; null si no cambia nada. */
export function decidirTelecom(
  partida: Partida,
  pais: string,
  accion: AccionTelecom,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  if ('cambio' in accion) return cambiarNormas(partida, pais, estado, accion.cambio, fecha);
  if ('subasta' in accion) return lanzarRed(partida, pais, estado, accion.subasta, fecha);
  if ('despliega' in accion) return desplegar(partida, pais, estado, accion.despliega, fecha);
  if ('cancela' in accion) return cancelar(partida, pais, estado, accion.cancela, fecha);
  return responder(partida, pais, estado, accion.ataque, fecha);
}

// ── Lo que se prevé ──

export interface PrevisionTelecom {
  nota: number;
  fibra: number;
  movil: number;
  usan: number;
  /** Lo que cambia el precio frente a hoy (tanto por uno). */
  precio: number;
  invierten: number;
  gasto: number;
  protege: number;
  amenaza: number;
}
const fotoDe = (estado: ConTelecom, precio: number): PrevisionTelecom => {
  const { telecom: t } = estado;
  const partes = partesDe(estado);
  return {
    nota: t.nota,
    fibra: media(partes, t.fibra),
    movil: media(partes, t.movil),
    usan: t.usan,
    precio: t.precio / precio - 1,
    invierten: t.invierten,
    gasto: Math.round(gastoAlAnio(estado)),
    protege: t.protege,
    amenaza: t.amenaza,
  };
};
/** Cómo estará dentro de unos años si se cambia algo (o se dan las frecuencias) y lo demás sigue igual. */
export function preverTelecom(
  estado: ConTelecom,
  accion: CambioTelecom | { subasta: ModoSubasta } | null,
  anios: readonly number[],
  fecha: string,
): PrevisionTelecom[] {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    territorio: estado.territorio,
    infraestructuras: estado.infraestructuras,
    telecom: estado.telecom,
  }) as unknown as ConTelecom;
  const { telecom: t } = copia;
  const { precio } = t;
  const lanzar = (modo: ModoSubasta, cuando: string): void => {
    const red = redQueEspera(t, cuando);
    if (!red) return;
    t.antes = t.movil.map((n, k) => Math.max(n, t.antes?.[k] ?? 0));
    t.movil = t.movil.map(() => 0);
    t.gen = red;
    t.subasta = modo;
  };
  if (accion && 'subasta' in accion) lanzar(accion.subasta, fecha);
  else if (accion) {
    const cambio = cambioDeTelecom(copia, accion, fecha);
    if (cambio) ponerCambio(t, cambio, fecha);
  }
  const salida: PrevisionTelecom[] = [];
  let hoy = fecha;
  let mes = 0;
  for (const anio of anios) {
    for (; mes < 12 * anio; mes++) {
      hoy = sumarMeses(hoy, 1);
      mesDeTelecom(copia, hoy, null);
    }
    salida.push(fotoDe(copia, precio));
  }
  return salida;
}

// ── Cada mes ──

/** La red nueva ya se puede montar: se avisa una vez al país del jugador. */
function avisarDeLaRed(partida: Partida, pais: string, estado: EstadoT, fecha: string): void {
  const red = redQueEspera(estado.telecom, fecha);
  const antes = redQueEspera(estado.telecom, sumarMeses(fecha, -1));
  if (!red || antes === red) return;
  avisar(
    partida,
    anotarDecision(partida, pais, 'redMovilLista', { fecha, popularidad: 0, telecom: { red } }),
    false,
  );
}
/** Donde hay elecciones, un juez puede anular la censura o el corte. */
function mirarElTribunal(
  partida: Partida,
  pais: string,
  estado: EstadoT,
  fecha: string,
  azar: Azar,
): void {
  const { telecom: t } = estado;
  if (t.control !== 'censurada' && t.control !== 'cortada') return;
  if (NIVELES_CONTROL.indexOf(t.control) <= NIVELES_CONTROL.indexOf(t.base.control)) return;
  if (!hayElecciones(estado) || !azar.probabilidad(L.tribunal)) return;
  const antes = t.control;
  t.control = NIVELES_CONTROL.indexOf(t.base.control) > 1 ? t.base.control : 'vigilada';
  const hecho = anotarDecision(partida, pais, 'tribunalInternet', {
    fecha,
    popularidad: -1.5,
    intensidad: 3,
    telecom: { control: [antes, t.control] },
  });
  if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
}

/** Sistema del motor: cada mes, internet en cada país; cada día, los ciberataques sin responder. */
export const sistemaTelecom: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    const { paisId } = partida.jugador;
    if (ritmo === 'diario') {
      const suyo = partida.paises[paisId];
      const ataque = suyo?.telecom?.ataque;
      if (ataque && fecha > ataque.hasta && completo(suyo)) {
        const hecho = responder(partida, paisId, suyo, 'recuperar', fecha);
        if (hecho) avisar(partida, hecho, false);
      }
      continue;
    }
    if (ritmo !== 'mensual') continue;
    const mundo = mundoTelecom(partida.paises, fecha);
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!completo(estado)) continue;
      const { telecom: t } = estado;
      const esDelJugador = id === paisId;
      for (const d of mesDeTelecom(estado, fecha, mundo)) {
        if (!esDelJugador) continue;
        const k = zonasDe(estado).indexOf(d.region);
        const hecho = anotarDecision(partida, id, 'internetRegion', {
          fecha,
          popularidad: decimas(
            D.popularidad[0]! +
              D.popularidad[1]! * (partesDe(estado)[k] ?? 0) * Math.max(0, d.meta - d.desde),
          ),
          telecom: { region: d.region, que: d.que, meta: d.meta },
          ...(d.region ? { territorio: { region: d.region } } : {}),
        });
        avisar(partida, hecho, false);
      }
      if (t.control === 'cortada' && t.base.control !== 'cortada') {
        cambiarPopularidad(estado, 'corteInternet', L.alMes);
      }
      mirarElTribunal(partida, id, estado, fecha, azar);
      if (esDelJugador) avisarDeLaRed(partida, id, estado, fecha);
      else comoIa(partida, id, estado, fecha, azar);
    }
  }
};

// ── Qué hacen los demás países ──

/** Las redes móviles que se podrían montar ya: cuantas más, más prisa. */
const esperan = ({ gen }: Telecom, fecha: string): number =>
  redQueEspera({ gen: (gen + 1) as Generacion }, fecha) ? 3 : 1;
function comoIa(partida: Partida, pais: string, estado: EstadoT, fecha: string, azar: Azar): void {
  const { telecom: t, economia, presupuesto, mercado, popularidad } = estado;
  const pib = Math.max(1, pibNominal(economia));
  const saldo = (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pib;
  const pobre = saldo < -0.06 || !!mercado?.quiebra || tutelado(mercado);
  // Las frecuencias de la red nueva: quien necesita dinero, al mejor postor.
  if (
    redQueEspera(t, fecha) &&
    azar.probabilidad(I.subasta[economia.nivelRenta] * esperan(t, fecha))
  ) {
    const modo = pobre ? 'caras' : azar.probabilidad(0.35) ? 'cobertura' : 'medias';
    lanzarRed(partida, pais, estado, modo, fecha);
    return;
  }
  // Va por detrás de los que se le parecen: ayudas, u obligar a las empresas.
  if (t.ventaja < -I.detras && t.dueno !== 'publica' && azar.probabilidad(I.ayuda)) {
    if (!pobre && (t.ayuda ?? 0) < 2) {
      t.ayuda = ((t.ayuda ?? 0) + 1) as NivelTelecom;
      apuntarGasto(estado);
    } else if (!t.obliga) t.obliga = 1;
    return;
  }
  // Los ciberataques enseñan.
  const [trasUno, sinMas] = I.ciber as [number, number];
  if (t.ciber < 3 && !pobre && azar.probabilidad(t.caido ? trasUno / 3 : sinMas)) {
    t.ciber = (t.ciber + 1) as NivelTelecom;
    apuntarGasto(estado);
    return;
  }
  if (!pobre && (t.ayudaCentros ?? 0) < 1 && azar.probabilidad(I.centros)) {
    t.ayudaCentros = 1;
    apuntarGasto(estado);
    return;
  }
  // El control: con protestas y poco apoyo, más; con mucho apoyo, a veces menos.
  const [sinElecciones, conElecciones] = I.controla as [number, number];
  const nivel = NIVELES_CONTROL.indexOf(t.control);
  const mandan = !hayElecciones(estado);
  if (
    popularidad < I.poca &&
    nivel < (mandan ? 3 : 1) &&
    azar.probabilidad(mandan ? sinElecciones / (nivel + 1) : conElecciones)
  ) {
    const control = NIVELES_CONTROL[nivel + 1]!;
    cambiarNormas(partida, pais, estado, { control }, fecha);
    return;
  }
  // (Cortarlo es para unas semanas: casi nadie lo aguanta más.)
  const sobra = t.control === 'cortada' && t.base.control !== 'cortada';
  if (
    (sobra && azar.probabilidad(0.45)) ||
    (nivel > 0 && popularidad > 58 && azar.probabilidad(I.afloja))
  ) {
    cambiarNormas(partida, pais, estado, { control: NIVELES_CONTROL[nivel - 1]! }, fecha);
    return;
  }
  if (pobre && t.dueno === 'publica' && azar.probabilidad(I.vende)) {
    cambiarNormas(partida, pais, estado, { dueno: 'competencia' }, fecha);
  }
}
