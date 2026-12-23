/**
 * Lo que se decide sobre quién presta al Estado y lo que pasa por ello (tarea f32-t2; decisiones del
 * jugador, 23/12/2026: «Elegir a quién se debe» y «Bonos para la población»):
 *
 * - Bonos para la población: una campaña de tres meses al interés que se elija. Las familias compran
 *   según la popularidad y lo que se les paga.
 * - Vender deuda a un país: barato, pero quien tiene mucha deuda ajena acaba pidiendo algo.
 * - Las presiones: un acreedor pide abrir el mercado, una empresa, apoyo o más interés. Se cede, se
 *   negocia, se deja pasar o se rechaza; si se enfada, vende la deuda y sube la prima de riesgo.
 *
 * La IA hace lo mismo con las mismas reglas. Motor puro; parámetros en src/sim/config/tenedores.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  ocurrir,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import { creditoDelPais } from './banca-publica';
import config from './config/tenedores.json';
import { anotarDecision } from './decisiones-ia';
import { durezaDe, golpear, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { emitirA, ponerTiposDelTesoro, totalIngresos, type Ministerio } from './presupuesto';
import { atender } from './respuestas';
import {
  anotarVenta,
  creditoQueFalta,
  loQueTiene,
  INTERESES_BONOS,
  parteDelPais,
  partesDe,
  PREFERENCIAS,
  repartoInicial,
  type InteresBonos,
  type Preferencia,
  type Tenedor,
} from './tenedores';
import { bancoDelPais } from './uniones';

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

// ── Quién presta en 2010 ──

/** Lo que tiene un país para prestar a otros: sus reservas y, si es rico, parte de su ahorro. */
export function ahorroDe(partida: Partida, id: string): number {
  const estado = partida.paises[id];
  if (!conDatos(estado)) return 0;
  const { economia, mercado } = estado;
  const suya = bancoDelPais(id, partida) === id;
  const reservas = suya ? (partida.monedas?.[id]?.reservas ?? 0) : 0;
  const ahorro =
    economia.nivelRenta === 'alto' ? config.prestamistas.porPib * pibNominal(economia) : 0;
  // (Quien vive de lo que le prestan otros presta poco.)
  return (
    config.prestamistas.porReservas * reservas +
    ahorro * ((mercado?.deficitExterior ?? 0) > 0.02 ? 0.25 : 1)
  );
}

/** Lo que pesa cada país entre los que prestan a otro: el ahorro, la cercanía y la moneda. */
function quienesPrestan(partida: Partida, pais: string): { id: string; peso: number }[] {
  const { region, moneda } = config.prestamistas;
  const suya = partida.paises[pais]?.mercado?.region;
  const banco = bancoDelPais(pais, partida);
  return Object.entries(partida.paises)
    .filter(([id, e]) => id !== pais && conDatos(e) && !e.mercado?.programa)
    .map(([id, e]) => ({
      id,
      peso:
        ahorroDe(partida, id) *
        (bancoDelPais(id, partida) === banco ? moneda : e.mercado?.region === suya ? region : 1),
    }))
    .filter(({ peso }) => peso > 0)
    .sort((a, b) => b.peso - a.peso);
}

/** Pone quién tiene la deuda de cada país (en una partida nueva o en una guardada sin ello). */
export function ponerTenedores(partida: Partida): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    const { presupuesto, economia } = estado;
    if (!presupuesto || !economia || presupuesto.tenedores) continue;
    const de2010 =
      (config.propios as Record<string, Record<Tenedor, number>>)[id] ??
      config.de2010[economia.nivelRenta];
    const mayores = quienesPrestan(partida, id).slice(0, config.prestamistas.cuantos);
    const total = mayores.reduce((n, { peso }) => n + peso, 0);
    presupuesto.tenedores = repartoInicial(
      presupuesto.deuda,
      { ...de2010 },
      Object.fromEntries(mayores.map((m) => [m.id, m.peso / total])),
    );
  }
}

/** Ofrece la deuda nueva a unos o a otros. */
export function preferir(partida: Partida, pais: string, preferencia: Preferencia): boolean {
  const { presupuesto, mercado } = partida.paises[pais] ?? {};
  const t = presupuesto?.tenedores;
  if (!t || !PREFERENCIAS.includes(preferencia) || t.preferencia === preferencia) return false;
  t.preferencia = preferencia;
  if (mercado) ponerTiposDelTesoro(mercado, presupuesto);
  return true;
}

// ── Los bonos para la población ──

const b = config.bonos;
export type ImpedimentoBonos = 'impago' | 'enMarcha' | 'hacePoco';
const sinPagar = (estado: PaisConDatos): boolean => {
  const tipo = estado.mercado?.programa?.tipo;
  return tipo === 'impago' || tipo === 'decidiendo';
};

/** Cuándo se puede lanzar otra campaña. */
export const proximosBonos = (estado: PaisConDatos): string | null => {
  const ultima = estado.presupuesto.tenedores?.campania;
  return ultima ? sumarMeses(ultima.fecha, b.cada) : null;
};

export function impedimentoBonos(estado: PaisConDatos, fecha: string): ImpedimentoBonos | null {
  if (!estado.presupuesto.tenedores || sinPagar(estado)) return 'impago';
  const { campania } = estado.presupuesto.tenedores;
  if (!campania) return null;
  if (campania.quedan > 0) return 'enMarcha';
  return fecha < proximosBonos(estado)! ? 'hacePoco' : null;
}

/** El tipo que se paga a las familias (tanto por uno). */
export const tipoDeLosBonos = (estado: PaisConDatos, interes: InteresBonos): number =>
  Math.max(
    b.tipoMinimo / 100,
    estado.presupuesto.tesoro.tipos.bonos5 + b.interes[interes].tipo / 100,
  );

/** Lo que se espera que compren las familias en una campaña (dólares). */
export function comprarianBonos(estado: PaisConDatos, interes: InteresBonos): number {
  const { presupuesto, popularidad, mercado } = estado;
  const confianza = entre(1 - ((mercado?.prima ?? 0) - b.desconfia) / 12, 0.15, 1);
  const hueco = Math.max(0, 1 - partesDe(presupuesto).poblacion / b.saturacion);
  return (
    b.capacidad *
    totalIngresos(presupuesto) *
    b.interes[interes].compra *
    (b.base + b.porPopularidad * popularidad) *
    hueco *
    confianza
  );
}

/** Lanza una campaña de bonos para la población. Devuelve si se ha podido. */
export function lanzarBonos(
  partida: Partida,
  pais: string,
  interes: InteresBonos,
  importe: number,
): boolean {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !INTERESES_BONOS.includes(interes) || !(importe > 0)) return false;
  if (impedimentoBonos(estado, partida.fecha)) return false;
  const ingresos = totalIngresos(estado.presupuesto);
  estado.presupuesto.tenedores!.campania = {
    fecha: partida.fecha,
    interes,
    tipo: tipoDeLosBonos(estado, interes),
    objetivo: entre(importe, b.minimo * ingresos, b.maximo * ingresos),
    vendido: 0,
    quedan: b.meses,
  };
  return true;
}

/** Un mes de campaña; al terminar se ve si ha sido un éxito. */
function venderBonos(partida: Partida, pais: string, estado: PaisConDatos, azar: Azar): void {
  const { presupuesto } = estado;
  const campania = presupuesto.tenedores!.campania;
  if (!campania || campania.quedan <= 0) return;
  const suerte = Math.max(0, 1 + b.azar * azar.normal());
  const venden = sinPagar(estado)
    ? 0
    : Math.min(
        campania.objetivo - campania.vendido,
        (comprarianBonos(estado, campania.interes) / b.meses) * suerte,
      );
  if (venden > 0) {
    emitirA(presupuesto, estado, venden, campania.tipo, b.plazoMeses);
    anotarVenta(presupuesto, { grupo: 'poblacion' }, venden);
    campania.vendido += venden;
  }
  campania.quedan -= 1;
  if (campania.quedan > 0) return;
  const parte = campania.vendido / campania.objetivo;
  const como = parte >= b.exito ? 'exito' : parte < b.fracaso ? 'fracaso' : 'normal';
  const popularidad = b.popularidad[como];
  const hecho = anotarDecision(partida, pais, 'bonosVendidos', {
    fecha: partida.fecha,
    dinero: campania.vendido,
    popularidad,
    intensidad: 1,
  });
  hecho.parte = Math.round(100 * parte);
  hecho.resultado = como === 'exito' ? 'bien' : como === 'fracaso' ? 'mal' : 'regular';
  if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
}

// ── Vender deuda a un país ──

const a = config.acuerdos;
export type ImpedimentoAcuerdo = 'impago' | 'prima' | 'hacePoco';

export const proximoAcuerdo = (estado: PaisConDatos): string | null => {
  const ultimo = estado.presupuesto.tenedores?.acuerdo;
  return ultimo ? sumarMeses(ultimo, a.cada) : null;
};

export function impedimentoAcuerdo(estado: PaisConDatos, fecha: string): ImpedimentoAcuerdo | null {
  if (!estado.presupuesto.tenedores || sinPagar(estado)) return 'impago';
  if ((estado.mercado?.prima ?? 0) > a.primaMaxima) return 'prima';
  const desde = proximoAcuerdo(estado);
  return desde && fecha < desde ? 'hacePoco' : null;
}

/** Lo que ofrece un país por la deuda de otro. */
export interface OfertaDePais {
  pais: string;
  /** Lo más que compra (dólares) y a qué tipo (tanto por uno). */
  maximo: number;
  tipo: number;
}

/** Los países que comprarían deuda hoy, con lo que ofrece cada uno. */
export function ofertasDePaises(partida: Partida, pais: string): OfertaDePais[] {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || impedimentoAcuerdo(estado, partida.fecha)) return [];
  const { presupuesto } = estado;
  const { vetos } = presupuesto.tenedores!;
  const ingresos = totalIngresos(presupuesto);
  const tipo = Math.max(0.0025, presupuesto.tesoro.tipos.bonos10 + a.tipo / 100);
  return quienesPrestan(partida, pais)
    .filter(
      ({ id }) => id !== partida.jugador.paisId && !(vetos?.[id] && partida.fecha < vetos[id]),
    )
    .slice(0, a.cuantos)
    .map(({ id }) => ({
      pais: id,
      maximo: Math.min(a.porIngresos * ingresos, a.porReservas * ahorroDe(partida, id)),
      tipo,
    }))
    .filter(({ maximo }) => maximo >= a.minimo * ingresos);
}

/** Le vende deuda a un país: el dinero llega al momento y ese país pasa a ser acreedor. */
export function venderAPais(
  partida: Partida,
  pais: string,
  quien: string,
  importe: number,
): boolean {
  const estado = partida.paises[pais];
  const oferta = ofertasDePaises(partida, pais).find((o) => o.pais === quien);
  if (!oferta || !conDatos(estado) || !(importe > 0)) return false;
  const { presupuesto } = estado;
  const dinero = entre(importe, a.minimo * totalIngresos(presupuesto), oferta.maximo);
  emitirA(presupuesto, estado, dinero, oferta.tipo, a.plazoMeses);
  anotarVenta(presupuesto, { pais: quien }, dinero);
  presupuesto.tenedores!.acuerdo = partida.fecha;
  const moneda = partida.monedas?.[quien];
  if (moneda) moneda.reservas = Math.max(0, moneda.reservas - dinero);
  const hecho = anotarDecision(partida, pais, 'deudaAPais', {
    fecha: partida.fecha,
    dinero,
    intensidad: 1,
  });
  hecho.acreedor = { pais: quien };
  return true;
}

// ── Las presiones de un acreedor ──

const pr = config.presion;
export const PETICIONES = ['mercado', 'empresa', 'apoyo', 'interes'] as const;
export type Peticion = (typeof PETICIONES)[number];
export type RespuestaAcreedor = keyof typeof pr.opciones;

interface DefinicionPeticion {
  peso: number;
  popularidad: number;
  produccion?: number;
  /** Lo que se cobra o se paga, por lo que se le debe (tanto por uno). */
  cobra?: number;
  cuesta?: number;
  servicio?: Partial<Record<Ministerio, number>>;
}
const PETICION = pr.peticiones as Record<Peticion, DefinicionPeticion>;

/** Lo que sube la prima de riesgo si un acreedor vende `parte` de toda la deuda (puntos). */
export const golpeDeVender = (parte: number, dureza = 1): number => pr.golpe * parte * dureza;

export interface PrevisionPresion {
  /** Lo que se le debe (dólares). */
  debe: number;
  /** Lo que se paga (negativo: se cobra), en dólares. */
  coste: number;
  popularidad: number;
  /** Lo que cambia la economía (tanto por uno). */
  produccion: number;
  servicio: Partial<Record<Ministerio, number>>;
  /** La deuda que vende, si se enfada (dólares), y lo que sube la prima (puntos). */
  vende: number;
  prima: number;
  /** Probabilidad de que se enfade (0 a 1). */
  riesgo: number;
}

/** Lo que trae cada respuesta a un acreedor (para enseñarlo antes de decidir). */
export function preverPresion(
  partida: Partida,
  hecho: Acontecimiento,
  opcion: RespuestaAcreedor,
): PrevisionPresion | null {
  const estado = partida.paises[hecho.pais];
  const { acreedor } = hecho;
  const o = pr.opciones[opcion] as {
    parte: number;
    vende: number;
    riesgo?: number;
    popularidad?: number;
  };
  if (!conDatos(estado) || !acreedor?.pide || !o) return null;
  const { presupuesto } = estado;
  const p = PETICION[acreedor.pide];
  const debe = loQueTiene(presupuesto.tenedores, acreedor.pais);
  const dureza = durezaDe(partida.opciones.dificultad);
  return {
    debe,
    coste: debe * o.parte * ((p.cuesta ?? 0) - (p.cobra ?? 0)),
    popularidad: p.popularidad * o.parte + (o.popularidad ?? 0),
    produccion: (p.produccion ?? 0) * o.parte,
    servicio: Object.fromEntries(
      Object.entries(o.parte > 0 ? (p.servicio ?? {}) : {}).map(([m, n]) => [m, n * o.parte]),
    ),
    vende: debe * o.vende,
    prima: golpeDeVender(parteDelPais(presupuesto, acreedor.pais) * o.vende, dureza),
    riesgo: o.vende > 0 ? (o.riesgo ?? 1) : 0,
  };
}

/** Lo que gana quien pide, si se le concede: ventas para sus empresas, prestigio o dinero. */
export function efectoEnQuienPide(
  partida: Partida,
  hecho: Acontecimiento,
  opcion: RespuestaAcreedor,
): { economia: number; popularidad: number; dinero: number } {
  const previsto = preverPresion(partida, hecho, opcion);
  const quien = partida.paises[hecho.acreedor?.pais ?? ''];
  const deudor = partida.paises[hecho.pais];
  const { gana } = config.pedir;
  if (!previsto || !conDatos(quien) || !conDatos(deudor)) {
    return { economia: 0, popularidad: 0, dinero: 0 };
  }
  const pierde = -previsto.produccion * pibNominal(deudor.economia);
  return {
    economia: Math.min(gana.maximo, (gana.economia * pierde) / pibNominal(quien.economia)),
    popularidad:
      hecho.acreedor!.pide === 'apoyo' ? gana.popularidad * pr.opciones[opcion].parte : 0,
    dinero: previsto.coste,
  };
}

/** Un acreedor vende la deuda que tiene: la compran los fondos, y la prima sube. */
export function venderDeuda(
  partida: Partida,
  pais: string,
  acreedor: string,
  parte: number,
): number {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.mercado) return 0;
  const { tenedores, deuda } = estado.presupuesto;
  const vende = (tenedores?.paises[acreedor] ?? 0) * entre(parte, 0, 1);
  if (vende <= 0) return 0;
  tenedores!.paises[acreedor]! -= vende;
  tenedores!.manos.fondos += vende;
  estado.mercado.recargo += golpeDeVender(vende / deuda, durezaDe(partida.opciones.dificultad));
  return vende;
}

/** El Gobierno responde a un acreedor que presiona. */
export function responderAlAcreedor(
  partida: Partida,
  hecho: Acontecimiento,
  opcion: RespuestaAcreedor,
  azar: Azar,
): boolean {
  const estado = partida.paises[hecho.pais];
  const previsto = preverPresion(partida, hecho, opcion);
  if (!previsto || !conDatos(estado) || !hecho.emergencia) return false;
  const quien = hecho.acreedor!.pais;
  const t = estado.presupuesto.tenedores!;
  const ganancia = efectoEnQuienPide(partida, hecho, opcion);
  const seEnfada = previsto.riesgo > 0 && azar.probabilidad(previsto.riesgo);
  // (Si no acepta el trato, no hay trato.)
  const trato = opcion === 'ceder' || (opcion === 'negociar' && !seEnfada);
  const popularidad = trato || opcion !== 'negociar' ? previsto.popularidad : 0;
  if (trato) {
    estado.tesoreria -= previsto.coste;
    if (previsto.coste > 0) hecho.coste += Math.round(previsto.coste);
    if (previsto.produccion) {
      golpear(estado.economia, { capital: 0, trabajo: 0, productividad: previsto.produccion });
      hecho.pib += previsto.produccion;
    }
    const { servicios } = estado.presupuesto;
    for (const [m, puntos] of Object.entries(previsto.servicio) as [Ministerio, number][]) {
      if (servicios) servicios.calidad[m] = entre(servicios.calidad[m] + puntos, 3, 98);
    }
    t.contentos = { ...t.contentos, [quien]: sumarMeses(partida.fecha, pr.contento) };
    // Y quien pide, gana.
    const acreedor = partida.paises[quien];
    if (conDatos(acreedor)) {
      acreedor.tesoreria += ganancia.dinero;
      cambiarPopularidad(acreedor, hecho.id, ganancia.popularidad);
      golpear(acreedor.economia, { capital: 0, trabajo: 0, productividad: ganancia.economia });
    }
  }
  cambiarPopularidad(estado, hecho.id, popularidad);
  hecho.popularidad += popularidad;
  if (seEnfada) {
    hecho.dinero = Math.round(venderDeuda(partida, hecho.pais, quien, pr.opciones[opcion].vende));
    if (opcion === 'plantarse') {
      t.vetos = { ...t.vetos, [quien]: sumarMeses(partida.fecha, pr.veto) };
    }
  }
  hecho.emergencia.opcion = opcion;
  hecho.emergencia.cerrada = true;
  if (opcion === 'negociar' && seEnfada) hecho.emergencia.falla = true;
  return true;
}

/** Un acreedor pide algo a cambio de no vender la deuda. */
export function presionar(
  partida: Partida,
  pais: string,
  acreedor: string,
  pide: Peticion,
  azar: Azar,
): Acontecimiento | null {
  const hecho = ocurrir(partida, {
    tipo: 'presionAcreedor',
    pais,
    fecha: partida.fecha,
    lugar: 0,
    intensidad: 3,
  });
  if (!hecho) return null;
  hecho.acreedor = { pais: acreedor, pide };
  partida.paises[pais]!.presupuesto!.tenedores!.presion = partida.fecha;
  atender(partida, hecho, azar);
  if (pais === partida.jugador.paisId) avisar(partida, hecho, true);
  return hecho;
}

/** La probabilidad de que un país presione este mes (0 a 1). */
export function riesgoDePresion(estado: PaisConDatos, acreedor: string, fecha: string): number {
  const { presupuesto } = estado;
  const t = presupuesto.tenedores;
  const parte = parteDelPais(presupuesto, acreedor);
  if (!t || parte < pr.desde || sinPagar(estado)) return 0;
  if (presupuesto.deuda < pr.deudaMinima * totalIngresos(presupuesto)) return 0;
  if (t.contentos?.[acreedor] && fecha < t.contentos[acreedor]) return 0;
  return pr.porParte * parte;
}

function mirarAcreedores(partida: Partida, pais: string, estado: PaisConDatos, azar: Azar): void {
  const t = estado.presupuesto.tenedores!;
  const { fecha } = partida;
  // (Los primeros seis meses, nadie: el Gobierno acaba de llegar.)
  const desde = t.presion ? sumarMeses(t.presion, pr.cada) : '2010-07-01';
  if (fecha < desde) return;
  const esJugador = pais === partida.jugador.paisId;
  for (const id of Object.keys(t.paises)) {
    if (id === partida.jugador.paisId || !conDatos(partida.paises[id])) continue;
    const riesgo = riesgoDePresion(estado, id, fecha) * (esJugador ? 1 : pr.ia);
    if (riesgo <= 0 || !azar.probabilidad(riesgo)) continue;
    presionar(partida, pais, id, elegirPeticion(azar), azar);
    return;
  }
}

function elegirPeticion(azar: Azar): Peticion {
  let resto = azar.siguiente() * PETICIONES.reduce((n, p) => n + PETICION[p].peso, 0);
  return PETICIONES.find((p) => (resto -= PETICION[p].peso) < 0) ?? 'interes';
}

// ── Mes a mes ──

/** Si se deja de pagar, las familias que compraron bonos lo notan más que nadie. */
function notarImpago(estado: PaisConDatos): void {
  const t = estado.presupuesto.tenedores!;
  const impago = estado.mercado?.programa?.tipo === 'impago';
  if (impago && !t.impago) {
    const puntos = config.impago.popularidad * partesDe(estado.presupuesto).poblacion;
    estado.popularidad = Math.max(0, estado.popularidad - puntos);
  }
  if (impago) t.impago = true;
  else delete t.impago;
}

/** Lo que decide un Gobierno de la IA cada enero. */
function decidirComoIa(partida: Partida, pais: string, estado: PaisConDatos, azar: Azar): void {
  const { ia } = config;
  if (azar.probabilidad(ia.preferencia)) preferir(partida, pais, azar.elegir(PREFERENCIAS));
  const ingresos = totalIngresos(estado.presupuesto);
  if (azar.probabilidad(ia.bonos)) {
    const interes = azar.elegir(INTERESES_BONOS);
    const animo = 0.7 + 0.8 * azar.siguiente();
    lanzarBonos(partida, pais, interes, animo * comprarianBonos(estado, interes));
  }
  if (azar.probabilidad(ia.acuerdo)) {
    const [oferta] = ofertasDePaises(partida, pais);
    if (oferta) {
      const importe = ingresos * (a.minimo + (a.porIngresos - a.minimo) * azar.siguiente());
      venderAPais(partida, pais, oferta.pais, importe);
    }
  }
}

/** Sistema de quién presta (tarea f32-t2): cada mes, después de los acreedores. */
export const sistemaTenedores: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conDatos(estado) || !estado.presupuesto.tenedores) continue;
      const { economia, presupuesto, banca } = estado;
      const t = presupuesto.tenedores!;
      for (const [id, hasta] of Object.entries(t.vetos ?? {})) {
        if (paso.fecha >= hasta) delete t.vetos![id];
      }
      if (economia.credito && banca) {
        economia.credito.oferta -=
          config.credito.retraso * creditoQueFalta(presupuesto, creditoDelPais(banca));
      }
      notarImpago(estado);
      venderBonos(partida, pais, estado, azar);
      mirarAcreedores(partida, pais, estado, azar);
      if (pais !== partida.jugador.paisId && paso.fecha.slice(5, 7) === '01') {
        decidirComoIa(partida, pais, estado, azar);
      }
    }
  }
};
