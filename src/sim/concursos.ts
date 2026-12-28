/**
 * Los concursos de comercio (mejora del comercio): pedir oferta a varios países a la vez para vender o comprar un producto. Se
 * publica lo que se quiere, el último día llegan las ofertas y se elige una, o ninguna. Cuantos más se presentan, mejor es el
 * precio; a cambio, cuesta dinero y hay que esperar.
 *
 * Los demás países también los convocan: el del jugador puede presentarse con un precio. Gana quien más le interesa a quien
 * convoca, y ganar obliga a cumplir. Motor puro, sin interfaz; los parámetros, en config/contratos.json (concurso).
 */
import type { Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { BIENES, loQueHay, loQueSePreve, precioDeHoy } from './bienes';
import { conComercio, type ConComercio } from './comercio';
import config from './config/contratos.json';
import {
  alFinal,
  comprometido,
  type Concurso,
  type ConcursoAjeno,
  type Condiciones,
  type OfertaDeContrato,
  type Papel,
} from './contratos';
import {
  acordar,
  ANIOS_DE_CONTRATO,
  anotar,
  condicionesAlAzar,
  conDatos,
  conQuienContratar,
  CRECE_CADA_ANIO,
  datosDelContrato,
  humorDe,
  impideAceptar,
  preverContrato,
  queContratar,
  type PideContrato,
  type PrevisionContrato,
} from './decidir-contratos';
import { sumarDias } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { numeroDe } from './personas';

const { concurso: C, interes: I, limites: L } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export type PideConcurso = Omit<Concurso, 'id' | 'hasta'>;
export type AccionConcursos =
  | { convoca: PideConcurso }
  | { retira: string }
  /** Presentarse a uno de otro país con ese precio (0: retirar la oferta). */
  | { presenta: { id: string; precio: number } };

// ── Los propios ──

export interface Aspirante {
  con: string;
  cantidad: number;
  precio: number;
}
export interface PrevisionConcurso {
  no: 'imposible' | 'muchos' | 'ya' | 'nada' | 'dinero' | null;
  /** Lo que cuesta convocarlo (dólares de 2010). */
  cuesta: number;
  /** Los que se presentarían, del mejor precio al peor. */
  vienen: Aspirante[];
}
/** Lo que ofrecería cada país: los que más lo necesitan (o a los que más les sobra), mejor cuantos más sean. */
export function quienesOfrecen(
  partida: Partida,
  pais: string,
  pide: PideConcurso,
  conHumor = false,
): Aspirante[] {
  const { bien, papel, cantidad, anios, tipo, crece, exclusivo } = pide;
  const hoy = precioDeHoy(partida, bien);
  const condiciones: Condiciones = {
    ...(tipo ? { tipo } : {}),
    ...(crece ? { crece } : {}),
    ...(exclusivo ? { exclusivo } : {}),
  };
  const suyos = Object.keys(partida.paises)
    .filter((con) => con !== pais)
    .map((con) => {
      const hay = loQueHay(partida, con, bien);
      return { con, suya: papel === 'vende' ? hay.compra : hay.sobra };
    })
    .sort((a, b) => b.suya - a.suya)
    .slice(0, 26)
    .flatMap(({ con, suya }) => {
      // (Cada uno ofrece por lo que le viene bien: puede ser solo una parte.)
      const suCantidad = Math.min(cantidad, 1.6 * I.mucho[0]! * suya);
      if (suCantidad < C.minimo * cantidad || suCantidad * hoy < L.minimo) return [];
      const redonda = suCantidad === cantidad ? cantidad : Number(suCantidad.toPrecision(2));
      const p = preverContrato(partida, pais, {
        ...{ con, bien, papel, cantidad: redonda, precio: hoy, anios },
        ...condiciones,
      });
      if (p.no && p.no !== 'espera') return [];
      const interes = p.interes + (conHumor ? humorDe(partida, con, bien) : 0);
      const cede = (interes - I.firma - 1.5) / (100 * I.precio);
      return cede > -0.12 ? [{ con, cantidad: redonda, cede: Math.min(0.12, cede) }] : [];
    })
    .sort((a, b) => b.cede - a.cede)
    .slice(0, C.vienen);
  const [cada, max] = C.mejora as [number, number];
  const mejora = Math.min(max, cada * Math.max(0, suyos.length - 1));
  const signo = papel === 'vende' ? 1 : -1;
  return suyos.map(({ con, cantidad: suya, cede }) => ({
    con,
    cantidad: suya,
    precio: hoy * (1 + (signo * Math.round(200 * (cede + mejora))) / 200),
  }));
}
export function preverConcurso(
  partida: Partida,
  pais: string,
  pide: PideConcurso,
): PrevisionConcurso {
  const estado = conDatos(partida, pais);
  const { bien, papel, cantidad, anios, crece = 0 } = pide;
  const vale = cantidad * precioDeHoy(partida, bien);
  const [parte, min, max] = C.cuesta as [number, number, number];
  const cuesta = entre(parte * vale, min, max);
  const nada = (no: PrevisionConcurso['no']): PrevisionConcurso => ({ no, cuesta, vienen: [] });
  if (!estado || !BIENES.includes(bien)) return nada('imposible');
  if (!ANIOS_DE_CONTRATO.includes(anios) || !CRECE_CADA_ANIO.includes(crece) || !(cantidad > 0))
    return nada('imposible');
  const ya = estado.comercio.concursos ?? [];
  if (ya.some((c) => c.bien === bien && c.papel === papel)) return nada('ya');
  if (ya.length >= C.cuantos) return nada('muchos');
  if (alFinal(cantidad, anios, crece) > loMasQueSePide(partida, pais, pide) * 1.0001)
    return nada('imposible');
  const vienen = quienesOfrecen(partida, pais, pide);
  const no = estado.tesoreria < cuesta * estado.economia.nivelPrecios ? 'dinero' : null;
  return { no: vienen.length ? no : 'nada', cuesta, vienen };
}
/** Lo más que se puede sacar a concurso: lo que se produce y se prevé producir, o lo que se gasta. */
export function loMasQueSePide(
  partida: Partida,
  pais: string,
  { bien, papel, anios }: Pick<PideConcurso, 'bien' | 'papel' | 'anios'>,
): number {
  const hay = loQueHay(partida, pais, bien);
  const tiene =
    papel === 'vende' ? hay.hace + loQueSePreve(partida, pais, bien, anios, hay) : hay.gasta;
  return Math.max(0, tiene - comprometido(partida, pais, bien, papel));
}
export function decidirConcursos(
  partida: Partida,
  pais: string,
  accion: AccionConcursos,
): Concurso | true | null {
  const estado = conDatos(partida, pais);
  if (!estado) return null;
  const { comercio: x } = estado;
  if ('convoca' in accion) {
    if (!BIENES.includes(accion.convoca.bien)) return null;
    const p = preverConcurso(partida, pais, accion.convoca);
    if (p.no) return null;
    const { bien, papel, cantidad, anios, tipo, crece, exclusivo } = accion.convoca;
    const c: Concurso = {
      id: `q${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
      ...{ bien, papel, cantidad: Number(cantidad.toPrecision(6)), anios },
      ...(tipo ? { tipo } : {}),
      ...(crece ? { crece } : {}),
      ...(exclusivo ? { exclusivo } : {}),
      hasta: sumarDias(partida.fecha, C.dias[0]!),
    };
    estado.tesoreria -= p.cuesta * estado.economia.nivelPrecios;
    x.concursos = [...(x.concursos ?? []), c];
    return c;
  }
  if ('retira' in accion) {
    // (También las ofertas que ya han llegado.)
    const antes = (x.concursos?.length ?? 0) + (x.ofertas?.length ?? 0);
    x.concursos = x.concursos?.filter((c) => c.id !== accion.retira);
    x.ofertas = x.ofertas?.filter((o) => o.concurso !== accion.retira);
    limpiar(x);
    return antes > (x.concursos?.length ?? 0) + (x.ofertas?.length ?? 0) ? true : null;
  }
  const { id, precio } = accion.presenta;
  const ajeno = x.ajenos?.find((c) => c.id === id);
  if (!ajeno || ajeno.hasta <= partida.fecha) return null;
  if (precio === 0) {
    if (ajeno.precio === undefined) return null;
    delete ajeno.precio;
    return true;
  }
  if (preverPresentarse(partida, pais, ajeno, precio).no) return null;
  ajeno.precio = Number(precio.toPrecision(6));
  return true;
}
function limpiar(x: ConComercio['comercio']): void {
  if (!x.concursos?.length) delete x.concursos;
  if (!x.ofertas?.length) delete x.ofertas;
  if (!x.ajenos?.length) delete x.ajenos;
}

// ── Los de los demás ──

const loQueFirmaria = (c: ConcursoAjeno, precio: number, cantidad = c.cantidad): PideContrato => ({
  ...{ con: c.con, bien: c.bien, papel: c.papel, cantidad, precio, anios: c.anios },
  ...(c.tipo ? { tipo: c.tipo } : {}),
  ...(c.crece ? { crece: c.crece } : {}),
  ...(c.exclusivo ? { exclusivo: c.exclusivo } : {}),
});
export interface PrevisionPresentarse {
  no: PrevisionContrato['no'];
  /** La probabilidad de ganar (0 a 1). */
  gana: number;
  p: PrevisionContrato;
}
/** Lo que se ajusta cada rival (siempre lo mismo para el mismo concurso). */
const ajusteDe = (partida: Partida, id: string, rival: string): number =>
  (numeroDe(`${partida.semilla}-${id}-${rival}`) % 60) / 1000 - 0.01;
/** La probabilidad de ganar un concurso ajeno con ese precio, frente a lo que ofrecerían los demás. */
export function preverPresentarse(
  partida: Partida,
  pais: string,
  concurso: ConcursoAjeno,
  precio: number,
): PrevisionPresentarse {
  const { id, con, bien, papel, rivales } = concurso;
  const p = preverContrato(partida, pais, loQueFirmaria(concurso, precio));
  const no = p.no === 'espera' ? null : p.no;
  if (no || p.interes < I.duda) return { no, gana: 0, p };
  const hoy = precioDeHoy(partida, bien);
  const signo = papel === 'vende' ? -1 : 1;
  const peso = (interes: number): number => Math.exp(interes / C.reparte);
  const deOtros = rivales.reduce((n, rival) => {
    if (rival === pais || !partida.paises[rival]) return n;
    const suyo = preverContrato(partida, rival, {
      ...loQueFirmaria(concurso, hoy * (1 + signo * ajusteDe(partida, id, rival))),
      con,
    });
    return n + (suyo.no && suyo.no !== 'espera' ? 0 : peso(suyo.interes));
  }, 0);
  return { no, gana: peso(p.interes) / (peso(p.interes) + deOtros), p };
}
/** Otro país saca a concurso algo que el del jugador puede vender (o comprar). */
function nuevoAjeno(partida: Partida, pais: string, estado: ConComercio, azar: Azar): void {
  const { comercio: x } = estado;
  if (x.ajenos?.length) return;
  const papel: Papel = azar.probabilidad(0.75) ? 'vende' : 'compra';
  const posibles = queContratar(partida, pais, papel, 8);
  const elegido = posibles[Math.floor(azar.siguiente() * posibles.length)];
  if (!elegido) return;
  const { bien } = elegido;
  const anios = azar.elegir([2, 3, 3, 5, 5, 8]);
  const suyos = conQuienContratar(partida, pais, { bien, papel, anios }, 8);
  const otro = suyos[Math.floor(azar.siguiente() * suyos.length)];
  if (!otro) return;
  const cantidad = Number(
    Math.min(otro.cantidad * (0.8 + 0.7 * azar.siguiente()), 0.8 * otro.p.maximo).toPrecision(2),
  );
  if (cantidad * precioDeHoy(partida, bien) < 5 * L.minimo) return;
  const concurso: ConcursoAjeno = {
    id: `q${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    ...{ con: otro.con, bien, papel, cantidad, anios, rivales: rivalesDe(partida, pais) },
    ...condicionesAlAzar(azar),
    hasta: sumarDias(partida.fecha, C.plazo),
  };
  if (!concurso.rivales.length) return;
  x.ajenos = [concurso];
  anotar(
    partida,
    pais,
    'concursoAjeno',
    { ...datosDe(concurso, otro.con), ofertas: concurso.rivales.length },
    { aviso: true },
  );

  /** Los que más tienen (o más necesitan), con los que se compite. */
  function rivalesDe(de: Partida, yo: string): string[] {
    return Object.keys(de.paises)
      .filter((id) => id !== yo && id !== otro!.con && conComercio(de.paises[id]))
      .map((id) => {
        const hay = loQueHay(de, id, bien);
        return { id, suya: papel === 'vende' ? hay.sobra : hay.compra };
      })
      .filter(({ suya }) => suya > cantidad)
      .sort((a, b) => b.suya - a.suya)
      .slice(0, C.rivales)
      .map(({ id }) => id);
  }
}
const datosDe = (
  { id, bien, papel, cantidad, hasta }: Concurso,
  con?: string,
  precio = 0,
): Parameters<typeof anotar>[3] => ({
  ...(con ? { con } : {}),
  bien,
  contrato: { id, bien, papel, cantidad, precio, hasta },
});

// ── Cada día y cada mes ──

/** El último día de un concurso propio: llegan las ofertas. */
function lleganOfertas(partida: Partida, pais: string, estado: ConComercio, c: Concurso): void {
  const { comercio: x } = estado;
  const vienen = quienesOfrecen(partida, pais, c, true);
  if (!vienen.length) {
    anotar(partida, pais, 'concursoNadie', datosDe(c), { aviso: true });
    return;
  }
  const { bien, papel, anios, tipo, crece, exclusivo } = c;
  const hasta = sumarDias(partida.fecha, C.dias[1]!);
  const ofertas = vienen.map(({ con, cantidad, precio }): OfertaDeContrato => ({
    id: `o${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    ...{ con, bien, papel, cantidad, precio, anios, hasta, concurso: c.id },
    ...(tipo ? { tipo } : {}),
    ...(crece ? { crece } : {}),
    ...(exclusivo ? { exclusivo } : {}),
  }));
  x.ofertas = [...(x.ofertas ?? []), ...ofertas];
  anotar(
    partida,
    pais,
    'concursoLlegan',
    { ...datosDe(c, ofertas[0]!.con, ofertas[0]!.precio), ofertas: ofertas.length },
    { aviso: true, importante: true },
  );
}
/** El último día de uno ajeno: gana uno de los que se presentan. */
function seResuelve(
  partida: Partida,
  pais: string,
  c: ConcursoAjeno,
  azar: Azar,
): Acontecimiento | null {
  const { precio, con, rivales } = c;
  if (precio !== undefined) {
    const { gana, p } = preverPresentarse(partida, pais, c, precio);
    if (!impideAceptar(p) && azar.probabilidad(gana)) {
      const contrato = acordar(partida, pais, loQueFirmaria(c, precio));
      const hecho = anotar(partida, pais, 'concursoGana', datosDelContrato(contrato, pais), {
        aviso: true,
      });
      return hecho;
    }
  }
  // Gana otro: el primero que pueda, empezando por uno al azar.
  const desde = Math.floor(azar.siguiente() * rivales.length);
  const hoy = precioDeHoy(partida, c.bien);
  const signo = c.papel === 'vende' ? -1 : 1;
  const quien = [...rivales.slice(desde), ...rivales.slice(0, desde)].find((rival) => {
    const pide = loQueFirmaria(c, hoy * (1 + signo * ajusteDe(partida, c.id, rival)));
    if (preverContrato(partida, rival, pide).no) return false;
    acordar(partida, rival, pide, 0);
    return true;
  });
  if (precio === undefined) return null;
  return anotar(
    partida,
    pais,
    'concursoPierde',
    { ...datosDe(c, con, precio), ...(quien ? { quien } : {}) },
    { aviso: true },
  );
}

export const sistemaConcursos: Sistema = (pasos, partida, azar) => {
  const yo = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    const estado = conDatos(partida, yo);
    if (!estado) return;
    const { comercio: x } = estado;
    if (ritmo === 'diario') {
      const acaban = (x.concursos ?? []).filter((c) => c.hasta <= fecha);
      const seDeciden = (x.ajenos ?? []).filter((c) => c.hasta <= fecha);
      if (!acaban.length && !seDeciden.length) continue;
      x.concursos = x.concursos?.filter((c) => c.hasta > fecha);
      x.ajenos = x.ajenos?.filter((c) => c.hasta > fecha);
      for (const c of acaban) lleganOfertas(partida, yo, estado, c);
      for (const c of seDeciden) seResuelve(partida, yo, c, azar);
      limpiar(x);
    } else if (ritmo === 'mensual' && azar.probabilidad(C.ajenos)) {
      nuevoAjeno(partida, yo, estado, azar);
    }
  }
};
