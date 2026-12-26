/**
 * Lo que pasa después de una reunión (tarea f34-t2): los acuerdos que se firman, las promesas que hay
 * que cumplir, las amenazas que se cumplen y las represalias. Todo se recuerda.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/reuniones.json.
 */
import {
  avisar,
  cambiarPopularidad,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import config from './config/reuniones.json';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, cambiarEmpleo, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { desconvocarPorPacto } from './huelgas';
import type { Agente } from './laboral';
import { pactar } from './pactos';
import { cesarMinistro, ponerRendimientos } from './ministros';
import {
  dineroQueDa,
  duraderos,
  leyQuePacta,
  escalaDe,
  fuerzaDe,
  inmediatos,
  ministerioDe,
  PETICION,
  POR_CLASE,
  riesgoDePublicarse,
  type EfectosDuraderos,
  type EfectosInmediatos,
  type Propuesta,
  type TipoPeticion,
} from './negociacion';
import type { Partida } from './partida';
import {
  DEL_PAIS,
  ministrosConQuienHablar,
  personajeDe,
  recordarle,
  type IdPersonaje,
  type Personaje,
} from './personajes';
import { emitirA } from './presupuesto';
import { comprobar, redactar, type Promesa } from './promesas';
import { anotarVenta } from './tenedores';

const { palabra: P, dinero: D, recuerdos: R } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Un acuerdo en vigor (o acabado hace poco), una represalia o una amenaza cumplida. */
export interface Acuerdo {
  id: string;
  con: IdPersonaje;
  /** Lo que se consiguió; en las otras, qué es. */
  pide: TipoPeticion | 'represalia' | 'amenaza';
  desde: string;
  hasta: string;
  efectos: EfectosDuraderos;
  /** Con quién se firmó: si es un ministro y se va, se acaba. */
  semilla?: number;
  /** Lo que ha subido la producción: se pierde al acabar un acuerdo de comercio. */
  produccion?: { propia: number; otra: number };
  /** Lo que se pagó, y cuándo se publica, si se publica. */
  dinero?: number;
  sale?: string;
  roto?: true;
}

const propio = (partida: Partida): PaisConDatos =>
  partida.paises[partida.jugador.paisId] as PaisConDatos;

export function cambiarPalabra(partida: Partida, puntos: number): void {
  const { reuniones } = propio(partida);
  if (reuniones) reuniones.palabra = entre(reuniones.palabra + puntos, 0, 100);
}

/** Le deja un recuerdo de los de la configuración. */
export function dejarRecuerdo(
  partida: Partida,
  id: IdPersonaje,
  tipo: keyof typeof R,
  parte = 1,
): void {
  const { puntos, meses } = R[tipo];
  recordarle(propio(partida), id, { tipo, puntos: puntos * parte, meses }, partida.fecha);
}

/** Algo de una reunión que queda en el historial del país. */
export function contar(
  partida: Partida,
  tipo:
    | 'acuerdoReunion'
    | 'firmaComercial'
    | 'firmaMigratoria'
    | 'firmaRechazada'
    | 'promesaCumplida'
    | 'promesaRota'
    | 'amenazaCumplida'
    | 'pagoPublicado',
  personaje: Personaje,
  datos: {
    popularidad?: number;
    coste?: number;
    dinero?: number;
    intensidad?: number;
    fecha?: string;
    pide?: Acuerdo['pide'];
    promesa?: Promesa;
  },
): Acontecimiento {
  const hecho = anotarDecision(partida, partida.jugador.paisId, tipo, {
    fecha: datos.fecha ?? partida.fecha,
    popularidad: datos.popularidad ?? 0,
    coste: datos.coste ?? 0,
    ...(datos.dinero ? { dinero: datos.dinero } : {}),
    intensidad: datos.intensidad ?? 1,
  });
  const { promesa } = datos;
  hecho.reunion = {
    con: personaje.id,
    semilla: personaje.semilla,
    ...(datos.pide ? { pide: datos.pide } : {}),
    ...(promesa
      ? {
          promesa: {
            tipo: promesa.tipo,
            ...(promesa.ministerio ? { ministerio: promesa.ministerio } : {}),
            ...(promesa.impuesto ? { impuesto: promesa.impuesto } : {}),
          },
        }
      : {}),
  };
  return hecho;
}

/** Suma a la producción de un país algo a lo largo de unos meses. */
function producir(estado: PaisConDatos, de: string, cuanto: number, meses = 12): void {
  if (!cuanto) return;
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    { de, meses, productividad: cuanto / meses, capital: 0, popularidad: 0 },
  ];
}

/** Lo que cambia de una vez (menos la popularidad, que va con lo que se cuenta). */
function aplicar(partida: Partida, personaje: Personaje, e: EfectosInmediatos, de: string): void {
  const estado = propio(partida);
  const { economia, presupuesto } = estado;
  if (e.precios) economia.preciosPendientes = (economia.preciosPendientes ?? 0) + e.precios;
  if (e.paro) cambiarEmpleo(economia, -e.paro);
  if (e.confianza) cambiarConfianza(economia, e.confianza);
  if (e.ingresos) estado.tesoreria += e.ingresos * pibNominal(economia);
  if (e.lealtad) {
    recordarle(
      estado,
      personaje.id,
      { tipo: 'acuerdo', puntos: e.lealtad, meses: 1 },
      partida.fecha,
    );
  }
  if (e.gasto) {
    const m = ministerioDe(personaje);
    for (const gasto of [
      presupuesto.ministerios[m],
      partida.presupuestoDecidido?.ministerios?.[m],
    ]) {
      if (!gasto) continue;
      for (const p of ['inversion', 'mantenimiento', 'programas'] as const) gasto[p] *= 1 + e.gasto;
    }
  }
  if (e.produccion) producir(estado, de, e.produccion);
  if (e.produccionOtro) {
    const otro = partida.paises[personaje.pais];
    if (otro?.economia && otro.presupuesto) {
      producir(otro as PaisConDatos, de, e.produccionOtro);
    }
  }
}

/** Firma lo que se ha acordado: se paga, se promete y empieza a contar. */
export function firmar(
  partida: Partida,
  personaje: Personaje,
  propuesta: Propuesta,
  azar: Azar,
): Acontecimiento {
  const estado = propio(partida);
  const reuniones = estado.reuniones!;
  const { pide, dinero, promesa } = propuesta;
  const { id } = personaje;
  const { fecha } = partida;
  const d = pide ? PETICION[pide] : null;
  const fuerza = pide ? fuerzaDe(partida, personaje, pide, { pendientes: false }) : 1;
  const deUnaVez = d ? inmediatos(d, fuerza) : {};
  const recibe = pide ? dineroQueDa(partida, personaje, pide) : 0;
  const riesgo = riesgoDePublicarse(partida, personaje, dinero);
  const escala = escalaDe(partida, personaje);
  estado.tesoreria -= dinero;
  const otro = personaje.clase === 'lider' ? partida.paises[personaje.pais]! : null;
  if (otro) otro.tesoreria += dinero;
  const tipo =
    pide === 'comercio'
      ? 'firmaComercial'
      : pide === 'frenarSalidas' || pide === 'trabajadores'
        ? 'firmaMigratoria'
        : 'acuerdoReunion';
  const hecho = contar(partida, tipo, personaje, {
    popularidad: deUnaVez.popularidad ?? 0,
    coste: dinero,
    dinero: recibe,
    intensidad: personaje.clase === 'lider' ? 2 : 1,
    ...(pide ? { pide } : {}),
  });
  aplicar(partida, personaje, deUnaVez, hecho.id);
  // (El pacto de una ley: vale para la que se ha llevado a la reunión.)
  const ley = leyQuePacta(pide);
  if (ley) pactar(estado, ley, id as Agente, fecha);
  if (id === 'sindicatos') desconvocarPorPacto(partida, pide);
  if (recibe > 0 && otro) {
    if (d!.prestamo) {
      const { presupuesto } = estado;
      emitirA(presupuesto, estado, recibe, presupuesto.tesoro.tipos.bonos5 * d!.tipo!, d!.plazo!);
      anotarVenta(presupuesto, { pais: personaje.pais }, recibe);
    } else estado.tesoreria += recibe;
    otro.tesoreria -= recibe;
  }
  if (d) {
    const [min, max] = D.destapado.meses as [number, number];
    reuniones.acuerdos = [
      ...(reuniones.acuerdos ?? []),
      {
        id: hecho.id,
        con: id,
        pide: pide!,
        desde: fecha,
        hasta: sumarMeses(fecha, d.meses),
        efectos: duraderos(d, personaje, fuerza),
        ...(personaje.clase === 'ministro' ? { semilla: personaje.semilla } : {}),
        ...(pide === 'comercio'
          ? {
              produccion: {
                propia: deUnaVez.produccion ?? 0,
                otra: deUnaVez.produccionOtro ?? 0,
              },
            }
          : {}),
        ...(dinero > 0 ? { dinero } : {}),
        ...(riesgo > 0 && azar.probabilidad(riesgo)
          ? { sale: sumarMeses(fecha, azar.entero(min, max)) }
          : {}),
      },
    ];
  }
  if (promesa) {
    const nueva: Promesa = { id: hecho.id, ...redactar(partida, personaje, promesa) };
    if (d) nueva.acuerdo = hecho.id;
    reuniones.promesas = [...(reuniones.promesas ?? []), nueva];
    hecho.reunion!.promesa = promesa;
  }
  // (Ceder sin recibir nada también se recuerda.)
  dejarRecuerdo(partida, id, !pide ? 'regalo' : dinero > 0 || promesa ? 'acuerdo' : 'favor');
  if (dinero > 0) {
    const parte = 1 - Math.exp(-dinero / Math.max(1, escala));
    recordarle(estado, id, { tipo: 'dinero', puntos: D.opinion * parte, meses: 18 }, fecha);
  }
  if (propuesta.amenaza) dejarRecuerdo(partida, id, 'amenaza');
  return hecho;
}
/** Acaba un acuerdo antes de tiempo: el comercio que había traído se pierde. */
function acabar(partida: Partida, acuerdo: Acuerdo, fecha: string): void {
  acuerdo.hasta = fecha;
  perderComercio(partida, acuerdo);
}
function perderComercio(partida: Partida, acuerdo: Acuerdo): void {
  const { produccion, con } = acuerdo;
  if (!produccion) return;
  delete acuerdo.produccion;
  producir(propio(partida), acuerdo.id, -produccion.propia);
  const otro = partida.paises[con.slice('lider-'.length)];
  if (otro?.economia && otro.presupuesto) {
    producir(otro as PaisConDatos, acuerdo.id, -produccion.otra);
  }
}

/** Cumple la amenaza que se hizo: tiene un coste, también para quien amenaza. */
export function cumplirAmenaza(partida: Partida, personaje: Personaje): Acontecimiento {
  const d = POR_CLASE[personaje.clase].amenaza;
  const reuniones = propio(partida).reuniones!;
  const deUnaVez = inmediatos(d);
  const hecho = contar(partida, 'amenazaCumplida', personaje, {
    popularidad: deUnaVez.popularidad ?? 0,
    intensidad: 2,
  });
  aplicar(partida, personaje, deUnaVez, hecho.id);
  if (d.meses > 0) {
    reuniones.acuerdos = [
      ...(reuniones.acuerdos ?? []),
      {
        id: hecho.id,
        con: personaje.id,
        pide: 'amenaza',
        desde: partida.fecha,
        hasta: sumarMeses(partida.fecha, d.meses),
        efectos: duraderos(d, personaje),
      },
    ];
  }
  // (Lo que hubiera acordado se acaba.)
  for (const a of reuniones.acuerdos ?? []) {
    if (a.con === personaje.id && a.pide === 'comercio') acabar(partida, a, partida.fecha);
  }
  if (d.cesa) {
    cesarMinistro(partida, partida.jugador.paisId, personaje.ministerio!);
  } else dejarRecuerdo(partida, personaje.id, 'amenazaCumplida');
  cambiarPalabra(partida, P.amenaza);
  return hecho;
}

// ── Mes a mes ──

function cumplir(partida: Partida, promesa: Promesa, fecha: string): void {
  const personaje = personajeDe(partida, promesa.con);
  if (!personaje) return;
  cambiarPalabra(partida, P.cumplida);
  dejarRecuerdo(partida, promesa.con, 'promesaCumplida');
  const hecho = contar(partida, 'promesaCumplida', personaje, {
    fecha,
    promesa,
    popularidad: config.alCumplir.popularidad,
  });
  avisar(partida, hecho, false);
}

/** Romper una promesa: se enfada quien la recibió, tiene represalias y los demás se fían menos. */
function romper(partida: Partida, promesa: Promesa, fecha: string): void {
  const personaje = personajeDe(partida, promesa.con);
  const estado = propio(partida);
  const reuniones = estado.reuniones!;
  cambiarPalabra(partida, P.rota);
  const { otros, mesesOtros, popularidad } = config.alRomper;
  for (const quien of DEL_PAIS) {
    if (quien === promesa.con) continue;
    recordarle(estado, quien, { tipo: 'palabraRota', puntos: otros, meses: mesesOtros }, fecha);
  }
  const suyo = reuniones.acuerdos?.find((a) => a.id === promesa.acuerdo);
  if (suyo && suyo.hasta > fecha) {
    suyo.roto = true;
    acabar(partida, suyo, fecha);
  }
  if (!personaje) return;
  const seFue = promesa.semilla !== undefined && promesa.semilla !== personaje.semilla;
  if (seFue) {
    // (Se prometió a un ministro que seguiría: los demás toman nota.)
    for (const m of ministrosConQuienHablar(partida)) {
      recordarle(estado, m.id, { tipo: 'palabraRota', puntos: otros, meses: mesesOtros }, fecha);
    }
  } else dejarRecuerdo(partida, promesa.con, 'promesaRota');
  const hecho = contar(partida, 'promesaRota', personaje, {
    fecha,
    promesa,
    popularidad,
    intensidad: 3,
  });
  avisar(partida, hecho, true);
  if (seFue) return;
  const { represalia } = POR_CLASE[personaje.clase];
  reuniones.acuerdos = [
    ...(reuniones.acuerdos ?? []),
    {
      id: hecho.id,
      con: promesa.con,
      pide: 'represalia',
      desde: fecha,
      hasta: sumarMeses(fecha, represalia.meses),
      efectos: duraderos(represalia, personaje),
    },
  ];
}

/** Mira cómo van las promesas y los acuerdos (`fecha`, el día 1). */
export function mesDeAcuerdos(partida: Partida, fecha: string): void {
  const estado = propio(partida);
  const reuniones = estado.reuniones!;
  for (const promesa of [...(reuniones.promesas ?? [])]) {
    const como = comprobar(partida, promesa, fecha);
    if (como === 'sigue') continue;
    reuniones.promesas = reuniones.promesas!.filter((p) => p !== promesa);
    if (como === 'cumplida') cumplir(partida, promesa, fecha);
    else if (como === 'rota') romper(partida, promesa, fecha);
  }
  for (const acuerdo of [...(reuniones.acuerdos ?? [])]) {
    if (
      acuerdo.semilla !== undefined &&
      acuerdo.hasta > fecha &&
      personajeDe(partida, acuerdo.con)?.semilla !== acuerdo.semilla
    ) {
      acuerdo.hasta = fecha;
    }
    if (acuerdo.sale && acuerdo.sale <= fecha) {
      delete acuerdo.sale;
      const personaje = personajeDe(partida, acuerdo.con);
      if (personaje) {
        const hecho = contar(partida, 'pagoPublicado', personaje, {
          fecha,
          popularidad: D.destapado.popularidad,
          coste: 0,
          dinero: acuerdo.dinero ?? 0,
          intensidad: 3,
        });
        cambiarPalabra(partida, P.destapado);
        if (acuerdo.con !== 'prensa') dejarRecuerdo(partida, 'prensa', 'destapado');
        avisar(partida, hecho, true);
      }
    }
    if (acuerdo.hasta <= fecha) perderComercio(partida, acuerdo);
    else if (acuerdo.efectos.alMes) cambiarPopularidad(estado, acuerdo.id, acuerdo.efectos.alMes);
  }
  // (Se recuerda lo de los últimos años, para que repetir lo mismo valga menos.)
  const desde = sumarMeses(fecha, -config.mesa.mesesRepetida);
  if (reuniones.acuerdos) {
    reuniones.acuerdos = reuniones.acuerdos.filter((a) => a.hasta >= desde);
  }
  if (estado.gabinete) ponerRendimientos(estado, fecha);
}
